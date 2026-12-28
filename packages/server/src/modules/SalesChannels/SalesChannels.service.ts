import { randomUUID } from 'node:crypto';
import type { Ability } from '@casl/ability';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { Knex } from 'knex';
import { fn } from 'objection';
import { TENANCY_DB_CONNECTION } from '../Tenancy/TenancyDB/TenancyDB.constants';
import {
  ChannelActionDto,
  ChannelBulkActionDto,
  ChannelMappingsDto,
  ChannelPreviewDto,
  ChannelRecordDto,
  ChannelStatusDto,
  SalesChannelDto,
  SalesChannelConnectionsDto,
} from './SalesChannel.dto';
import { ChannelRefundService } from './ChannelRefund.service';
import { canRefund, presentRefunds, type RefundLink } from './ChannelRefunds';
import { ChannelPostingService } from './ChannelPosting.service';
import {
  canUndoPosting,
  ChannelUndoService,
  undoAvailability,
} from './ChannelUndo.service';
import { ChannelProductService } from './ChannelProduct.service';
import { ChannelCustomerService } from './ChannelCustomer.service';
import { ChannelMappingsService } from './ChannelMappings.service';
import { ChannelTrackingService } from './ChannelTracking.service';
import { canPost, paymentReference } from './ChannelPayments';
import {
  fingerprint,
  matchesPostedSale,
  planOrder,
  trackedSaleHash,
  ChannelContext,
  OrderSnapshot,
} from './ChannelOrderPreview';
import {
  isMissingChannelSchema,
  SalesChannel,
  SalesChannelProvider,
} from './models/SalesChannel';
import { SalesChannelRecord } from './models/SalesChannelRecord';
import { SalesChannelRefund } from './models/SalesChannelRefund';
import type {
  ChannelAutoPostSelection,
  ChannelConnector,
} from './ChannelConnector';

interface RegisterRow extends SalesChannelRecord {
  invoiceReference?: string | null;
  paymentReference?: string | null;
  paidAmount?: number | null;
  paymentAmount?: number | null;
  allocatedAmount?: number | null;
  deliveredAt?: Date | null;
}

/**
 * Bind the review to the store, settings and exact generation of sale and refund documents.
 */
function revision(
  store: SalesChannel,
  record: SalesChannelRecord,
  context: Pick<ChannelContext, 'currency' | 'timezone'>,
  claims: Pick<
    SalesChannelRefund,
    'refundId' | 'creditNoteId' | 'refundPaymentId'
  >[] = [],
): string {
  return fingerprint(
    store.id,
    store.version,
    store.previewId,
    record.id,
    record.snapshot,
    !!record.excluded,
    record.decisionVersion,
    record.invoiceId,
    record.paymentId,
    record.paymentClaim,
    record.postedHash,
    claims.map(
      /**
       * Both register and command queries return claims in primary-key order.
       */
      (claim) => [claim.refundId, claim.creditNoteId, claim.refundPaymentId],
    ),
    context.currency,
    context.timezone,
  );
}

/**
 * Disallows stale settings writes from other tabs or in-flight requests.
 */
export function checkVersion(
  store: SalesChannel | undefined,
  expected: number,
) {
  if ((store?.version ?? 0) !== expected)
    throw new ConflictException(
      'Store settings changed. Refresh the channel and try again.',
    );
}

/**
 * Returns a typed mapping version without exposing the stored credential envelope.
 */
function savedMappings(store?: SalesChannel): ChannelMappingsDto | undefined {
  if (store?.mappings)
    return { ...JSON.parse(store.mappings), version: store.version };
}

/**
 * The original payment claim still prevents duplicate imports after either document is deleted.
 */
function isPosted(row: SalesChannelRecord): boolean {
  return !!(row.paymentClaim || row.invoiceId || row.paymentId);
}

/**
 * Only unposted orders on an opted-in store can override the shared mapping.
 */
function reviewedOrder(
  store: SalesChannel,
  row: SalesChannelRecord,
): OrderSnapshot {
  const order: OrderSnapshot = JSON.parse(row.snapshot);
  if (!store.customerTrackingEnabled || isPosted(row)) delete order.customerId;
  return order;
}

@Injectable()
export class SalesChannelsService {
  private readonly logger = new Logger(SalesChannelsService.name);

  /**
   * Keeps all configuration and posting identities in the active workspace database.
   */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly cls: ClsService,
    private readonly mappings: ChannelMappingsService,
    private readonly posting: ChannelPostingService,
    private readonly undo: ChannelUndoService,
    private readonly refunds: ChannelRefundService,
    private readonly products: ChannelProductService,
    private readonly customers: ChannelCustomerService,
    private readonly tracking: ChannelTrackingService,
  ) {}

  /**
   * Lists public connection details without loading secrets, mappings or the register.
   */
  async connections(
    connector: ChannelConnector,
  ): Promise<SalesChannelConnectionsDto> {
    const stores = await SalesChannel.query(this.tenantDb())
      .select('id', 'name', 'storeUrl', 'status', 'version', 'lastSyncAt')
      .where({ provider: connector.provider })
      .orderBy('id');
    return {
      ...connector.settings(),
      connections: stores.map(
        /**
         * Keep the response independent of the model's credential envelope.
         */
        ({ id, name, storeUrl, status, version, lastSyncAt }) => ({
          id,
          name,
          storeUrl,
          status,
          version,
          lastSyncAt: lastSyncAt?.toISOString(),
        }),
      ),
    };
  }

  /**
   * Resolves the store in a consistent lock order and rejects ambiguous legacy calls.
   */
  async store(
    db: Knex,
    provider: SalesChannelProvider,
    channelId?: number,
    lock = false,
  ): Promise<SalesChannel | undefined> {
    const query = SalesChannel.query(db).where({ provider });
    if (lock) query.forUpdate();
    if (channelId !== undefined) {
      const store = await query.findById(channelId);
      if (!store) throw new NotFoundException('Store connection not found.');
      return store;
    }
    const [store, other] = await query.limit(2);
    if (other) throw new ConflictException('Select a store connection first.');
    return store;
  }

  /**
   * Prevents a paused, disconnected or replaced store from accepting pending work.
   */
  async activeStore(
    db: Knex,
    provider: SalesChannelProvider,
    channelId?: number,
    lock = false,
  ): Promise<SalesChannel> {
    const store = await this.store(db, provider, channelId, lock);
    if (store?.status !== 'connected' || !store.credentials)
      throw new ConflictException('Connect or resume the store first.');
    return store;
  }

  /**
   * Returns a fresh projection of the latest preview against the current mappings.
   */
  async getChannel(
    ability: Ability,
    connector: ChannelConnector,
    channelId?: number | null,
  ): Promise<SalesChannelDto> {
    const { provider } = connector;
    const db = this.tenantDb();
    // A cancelled new-store approval has no register, even if other stores exist.
    const store =
      channelId === null
        ? undefined
        : await this.store(db, provider, channelId);
    const mappings = savedMappings(store);
    const context = await this.mappings.resolve(db, mappings, connector.rules);
    const result: SalesChannelDto = {
      ...connector.settings(),
      id: store?.id,
      canPost: canPost(ability),
      canRefund: canRefund(ability),
      currency: context.currency,
      status: store?.status ?? 'disconnected',
      name: store?.name ?? '',
      storeUrl: store?.storeUrl ?? '',
      version: store?.version ?? 0,
      webhooksEnabled: !!store?.webhookRoute,
      stockSyncEnabled: store?.stockSyncVersion != null,
      autoPostEnabled: !!store?.autoPostBy,
      productTrackingEnabled: !!store?.productTrackingEnabled,
      customerTrackingEnabled: !!store?.customerTrackingEnabled,
      transactionStartDate: store?.transactionStartDate ?? undefined,
      ordersChanged: !!store?.pendingWebhook,
      lastSyncAt: store?.lastSyncAt?.toISOString(),
      mappings,
      records: [],
    };
    if (!store?.previewId) return result;
    const rows = await SalesChannelRecord.query(db)
      .alias('r')
      .leftJoinRelated('[invoice, payment, allocation]')
      .where({ 'r.channelId': store.id, 'r.previewId': store.previewId })
      .select(
        'r.*',
        'invoice.referenceNo as invoiceReference',
        'invoice.deliveredAt',
        'invoice.paymentAmount as paidAmount',
        'payment.referenceNo as paymentReference',
        'payment.amount as paymentAmount',
        'allocation.paymentAmount as allocatedAmount',
      )
      .orderBy('r.id', 'desc')
      .castTo<RegisterRow[]>();
    const refundClaims = new Map<number, RefundLink[]>();
    const postedIds = rows
      .filter(
        /** Only a posted sale can have a credit in this workspace. */
        isPosted,
      )
      .map(
        /**
         * Include claims even if the store no longer returns a refund.
         */
        (row) => row.id,
      );
    let undoAbility: Ability | undefined = ability;
    if (postedIds.length) {
      try {
        const claims = await SalesChannelRefund.query(db)
          .alias('r')
          .leftJoinRelated('[creditNote, refundPayment]')
          .where('r.channelId', store.id)
          .whereIn('r.recordId', postedIds)
          .orderBy('r.id')
          .select(
            'r.recordId',
            'r.refundId',
            'r.creditHash',
            'r.creditNoteId',
            'r.refundPaymentId',
            'creditNote.amount as creditAmount',
            'creditNote.refundedAmount',
            'creditNote.invoicesAmount',
            'refundPayment.amount as returnedAmount',
            'refundPayment.creditNoteId as returnedCreditId',
          )
          .castTo<RefundLink[]>();
        for (const claim of claims) {
          if (!refundClaims.has(claim.recordId))
            refundClaims.set(claim.recordId, []);
          refundClaims.get(claim.recordId).push(claim);
        }
      } catch (error) {
        // Tenants awaiting the refund migration can still view their invoices.
        if (!isMissingChannelSchema(error)) throw error;
        result.canRefund = false;
        undoAbility = undefined;
      }
    }
    result.records = await this.projectRecords(
      store,
      connector,
      context,
      rows,
      refundClaims,
      undoAbility,
    );
    return result;
  }

  /**
   * Use the register's readiness checks for both manual and automatic posting.
   */
  private async projectRecords(
    store: SalesChannel,
    connector: ChannelConnector,
    context: ChannelContext,
    rows: RegisterRow[],
    refundClaims = new Map<number, RefundLink[]>(),
    undoAbility?: Ability,
  ): Promise<ChannelRecordDto[]> {
    const db = this.tenantDb();
    const records: ChannelRecordDto[] = [];
    const references: string[] = [];
    const claims: string[] = [];
    const snapshots: OrderSnapshot[] = [];
    // A matching payment may have arrived in a different sync batch.
    const transactions = new Set<string>();
    const duplicates = new Set<string>();
    for (const row of rows) {
      const snapshot = reviewedOrder(store, row);
      snapshots.push(snapshot);
      if (snapshot.transactionId && transactions.has(snapshot.transactionId))
        duplicates.add(snapshot.transactionId);
      transactions.add(snapshot.transactionId);
      if (isPosted(row)) continue;
      const reference = connector.invoiceReference(store.id, row.orderId);
      const transaction = paymentReference(snapshot, reference);
      references.push(reference);
      if (transaction) {
        references.push(transaction);
        claims.push(connector.transactionClaim(transaction));
      }
    }
    if (store.customerTrackingEnabled)
      await this.customers.checkAvailability(db, snapshots, context.currency);
    if (store.productTrackingEnabled && references.length)
      context.productItems = await this.products.linkedItems(
        db,
        store.id,
        snapshots,
        'preview',
      );
    const existing = await this.posting.findDuplicateReferences(references);
    const claimed = new Set<string>();
    if (claims.length) {
      const matches = await SalesChannelRecord.query(db)
        .whereIn('paymentClaim', claims)
        .select('paymentClaim');
      for (const match of matches) claimed.add(match.paymentClaim);
    }
    for (const [index, row] of rows.entries()) {
      const snapshot = snapshots[index];
      if (duplicates.has(snapshot.transactionId)) {
        const issue = 'Multiple orders share the same payment reference.';
        if (!snapshot.issues.includes(issue)) snapshot.issues.push(issue);
      }
      const reference = connector.invoiceReference(store.id, row.orderId);
      const transaction = paymentReference(snapshot, reference);
      const duplicate =
        existing.has(reference) ||
        existing.has(transaction) ||
        claimed.has(connector.transactionClaim(transaction));
      records.push(
        this.present(
          store,
          row,
          snapshot,
          context,
          duplicate,
          connector,
          refundClaims.get(row.id) ?? [],
          undoAbility,
        ),
      );
    }
    return records;
  }

  /**
   * Keeps later refunds and financial edits visible without making the sale importable again.
   */
  private present(
    store: SalesChannel,
    row: RegisterRow,
    snapshot: OrderSnapshot,
    context: ChannelContext,
    duplicate: boolean,
    connector: ChannelConnector,
    claims: RefundLink[],
    undoAbility?: Ability,
  ): ChannelRecordDto {
    let issues = [...snapshot.issues];
    let status: ChannelRecordDto['status'];
    const reference = connector.invoiceReference(store.id, row.orderId);
    if (isPosted(row)) {
      status = 'posted';
      if (!matchesPostedSale(snapshot, row.postedHash))
        issues.push(
          'The source has changed since posting. Review the linked invoice and payment.',
        );
      else if (
        !row.deliveredAt ||
        row.invoiceReference !== reference ||
        row.paymentReference !== paymentReference(snapshot, reference) ||
        row.paidAmount !== snapshot.total ||
        row.paymentAmount !== snapshot.total ||
        row.allocatedAmount !== snapshot.total
      )
        issues.push(
          'The linked invoice or payment has changed or is missing. Check the original posting before making adjustments.',
        );
    } else if (row.excluded) {
      status = 'excluded';
    } else {
      issues = planOrder(snapshot, context, reference).issues;
      if (duplicate)
        issues.push(
          'An invoice, receipt or payment reference may already be in use.',
        );
      const waiting = connector.isWaiting(snapshot.sourceStatus);
      status = waiting ? 'waiting' : issues.length ? 'review' : 'ready';
    }
    const refunds = presentRefunds(
      snapshot,
      claims,
      issues,
      status === 'posted',
    );
    // A pending store refund has no local documents to undo. Only integrity issues block Undo.
    const blockedReason = issues[0];
    if (
      status === 'posted' &&
      !blockedReason &&
      refunds?.some(
        /**
         * A manual credit may legitimately have no payment yet.
         */
        (entry) =>
          !entry.creditNoteId || (entry.paid && !entry.refundPaymentId),
      )
    )
      issues.push(
        'Refund sync is pending. Check the original documents and retry.',
      );
    return {
      id: row.id,
      customerId: snapshot.customerId,
      orderId: snapshot.orderId,
      number: snapshot.number,
      sourceStatus: snapshot.sourceStatus,
      date: snapshot.date,
      currency: snapshot.currency,
      total: snapshot.total,
      tax: snapshot.tax,
      refundTotal: snapshot.refundTotal,
      refunds,
      method: snapshot.method,
      transactionId: snapshot.transactionId,
      lines: snapshot.lines,
      status,
      issues,
      revision: revision(store, row, context, claims),
      ...(status === 'posted' &&
        undoAbility &&
        undoAvailability(undoAbility, store, row, claims, blockedReason)),
      invoiceId: row.invoiceId ?? undefined,
      paymentId: row.paymentId ?? undefined,
    };
  }

  /**
   * Applies a configuration change once, invalidating all pending approvals.
   */
  async updateVersion(
    { id, provider, version }: SalesChannel,
    changes: Partial<SalesChannel>,
    trx?: Knex.Transaction,
  ) {
    const count = await SalesChannel.query(trx ?? this.tenantDb())
      .where({ id, provider, version })
      .patch({ ...changes, version: version + 1 });
    if (!count)
      throw new ConflictException(
        'Store settings changed. Refresh the channel and try again.',
      );
  }

  /**
   * Removes credentials on disconnect while retaining the permanent duplicate checks.
   */
  async changeStatus(
    { channelId, version, status }: ChannelStatusDto,
    connector: ChannelConnector,
  ) {
    const { provider } = connector;
    const store = await this.store(this.tenantDb(), provider, channelId);
    checkVersion(store, version);
    if (!store?.credentials)
      throw new ConflictException('Reconnect the store with a valid key.');
    if (status === 'disconnected') {
      await connector.disconnect(store);
      return store.id;
    }
    await this.updateVersion(store, { status });
    if (status === 'connected' && store.status === 'paused') {
      if (store.autoPostBy) await connector.requestAutoPost(store.id);
      await connector.requestSync(store.id);
    }
    return store.id;
  }

  /**
   * Accepts only existing, compatible accounting targets in this tenant.
   */
  async saveMappings(body: ChannelMappingsDto, connector: ChannelConnector) {
    const { provider } = connector;
    const db = this.tenantDb();
    const store = await this.activeStore(db, provider, body.channelId);
    checkVersion(store, body.version);
    const { mappingIssues } = await this.mappings.resolve(
      db,
      body,
      connector.rules,
    );
    if (mappingIssues.length)
      throw new BadRequestException(mappingIssues.join(' '));
    await this.updateVersion(store, {
      mappings: JSON.stringify({ ...body, channelId: undefined }),
    });
    if (store.autoPostBy) await connector.requestAutoPost(store.id);
    return store.id;
  }

  /**
   * Replaces the visible preview atomically and retains claims from every earlier run.
   */
  async preview(body: ChannelPreviewDto, connector: ChannelConnector) {
    const store = await this.activeStore(
      this.tenantDb(),
      connector.provider,
      body.channelId,
    );
    const snapshots = await connector.scan(store, body);
    await this.savePreview(store, snapshots, connector);
    return store.id;
  }

  /**
   * Rejects newly discovered older sales while still following refunds on existing orders.
   */
  private async eligibleOrders(
    trx: Knex.Transaction,
    store: SalesChannel,
    snapshots: OrderSnapshot[],
  ) {
    const start = store.transactionStartDate;
    if (!start) return snapshots;
    // A provider can report an older transaction as modified today, including via webhook.
    const earlierIds: string[] = [];
    for (const order of snapshots) {
      // Use the organization-local payment or creation date shown in the register.
      if (order.date < start) earlierIds.push(order.orderId);
    }
    if (!earlierIds.length) return snapshots;
    // Limit the lookup to orders outside the current import period.
    const rows = await SalesChannelRecord.query(trx)
      .select('orderId')
      .where({ channelId: store.id })
      .whereIn('orderId', earlierIds);
    const known = new Set<string>();
    for (const row of rows) known.add(row.orderId);
    return snapshots.filter(
      /**
       * A later start date leaves existing sales and their refund history intact.
       */
      (order) => order.date >= start || known.has(order.orderId),
    );
  }

  /**
   * Commits a complete manual preview or an incremental sync together with its progress.
   */
  async savePreview(
    store: SalesChannel,
    incoming: OrderSnapshot[],
    connector: ChannelConnector,
    sync?: { cursor?: number; marker?: string; orderId?: string },
  ) {
    const previewId = (sync && store.previewId) || randomUUID();
    const marker = sync ? sync.marker : store.pendingWebhook;
    const products =
      store.productTrackingEnabled && incoming.length
        ? await connector.products?.(store, incoming)
        : undefined;
    await this.tenantDb().transaction(
      /**
       * Serialize snapshot replacement and late refunds with approvals, disconnects and other scans.
       */
      async (trx) => {
        // Reconnecting an unmapped store also locks the workspace before updating the store.
        if (store.customerTrackingEnabled && incoming.length)
          await this.customers.lockCustomerImports(trx);
        const current = await this.activeStore(
          trx,
          store.provider,
          store.id,
          true,
        );
        checkVersion(current, store.version);
        if (
          current.id !== store.id ||
          current.previewId !== store.previewId ||
          current.syncRevision !== store.syncRevision
        )
          throw new ConflictException('A newer sync has already finished.');

        // Serialize first-time matches across stores before taking the tenant's item snapshot.
        const preferredAccounts = products?.length
          ? await this.products.lockItemSettings(trx)
          : undefined;
        const snapshots = await this.eligibleOrders(trx, current, incoming);
        // A manual rescan after opting in must include previously synced, unchanged orders.
        if (current.customerTrackingEnabled)
          await this.customers.save(trx, current, snapshots);
        if (products?.length && current.productTrackingEnabled) {
          await this.products.save(
            trx,
            current,
            snapshots,
            products,
            savedMappings(current)?.salesAccountId,
            preferredAccounts,
          );
        }
        const updates = sync
          ? await this.changedSnapshots(trx, store, snapshots)
          : snapshots;
        for (const snapshot of updates) {
          await SalesChannelRecord.query(trx)
            .insert({
              channelId: store.id,
              orderId: snapshot.orderId,
              previewId,
              snapshot: JSON.stringify(snapshot),
            })
            .onConflict(['channelId', 'orderId'])
            .merge(['snapshot', 'previewId']);
        }
        const refunded = snapshots.filter(
          /**
           * Revisit unchanged evidence as well so a previously blocked credit can recover.
           */
          (order) => order.refunds?.length && !order.issues.length,
        );
        if (refunded.length)
          await this.syncRefunds(trx, store, refunded, connector);
        await SalesChannel.query(trx)
          .where({ id: store.id })
          .patch({
            previewId,
            lastSyncAt: new Date(),
            ...(sync && { syncRevision: current.syncRevision + 1 }),
            ...(sync?.cursor !== undefined && { syncCursor: sync.cursor }),
            // Keep notifications that arrived while the store was being scanned.
            ...(marker &&
              marker === current.pendingWebhook && {
                pendingWebhook: null,
              }),
          });
      },
    );
    // Native invoice commands must be able to read newly committed items and customers.
    if (store.autoPostBy) {
      const selection = sync?.orderId ? { orderId: sync.orderId } : undefined;
      await connector.requestAutoPost(store.id, selection);
    }
  }

  /**
   * Ignore queued work for removed, paused, unmapped or opted-out stores.
   */
  private async autoPostStore(channelId: number, connector: ChannelConnector) {
    const store = await SalesChannel.query(this.tenantDb()).findOne({
      id: channelId,
      provider: connector.provider,
      status: 'connected',
    });
    if (
      store?.autoPostBy &&
      store.credentials &&
      store.previewId &&
      store.mappings
    )
      return store;
  }

  /**
   * Select ready revisions in the background without putting order details in the queue.
   */
  async findReady(
    channelId: number,
    connector: ChannelConnector,
    selection?: ChannelAutoPostSelection,
  ): Promise<Pick<ChannelRecordDto, 'id' | 'revision'>[]> {
    const store = await this.autoPostStore(channelId, connector);
    if (!store) return [];

    // Retain excluded orders for duplicate detection but skip historical documents and refunds.
    const db = this.tenantDb();
    const pending = SalesChannelRecord.query(db)
      .where({ channelId, previewId: store.previewId })
      .whereNull('paymentClaim')
      .whereNull('invoiceId')
      .whereNull('paymentId')
      .orderBy('id');
    // Webhooks and restores need only their affected orders. Approval still checks the entire register under lock.
    if (selection) {
      if ('orderId' in selection) pending.where('orderId', selection.orderId);
      else pending.whereIn('id', selection.recordIds);
    }
    const rows = await pending;
    if (!rows.length) return [];
    const context = await this.mappings.resolve(
      db,
      savedMappings(store),
      connector.rules,
    );
    const records = await this.projectRecords(store, connector, context, rows);
    const ready: Pick<ChannelRecordDto, 'id' | 'revision'>[] = [];
    for (const { id, revision, status } of records) {
      if (status === 'ready') ready.push({ id, revision });
    }
    return ready;
  }

  /**
   * Reauthorize one queued order and let the worker retry failures independently.
   */
  async postAutomatically(
    channelId: number,
    connector: ChannelConnector,
    recordId: number,
    expectedRevision: string,
  ): Promise<void> {
    const store = await this.autoPostStore(channelId, connector);
    if (!store) return;
    const db = this.tenantDb();
    const row = await SalesChannelRecord.query(db).findOne({
      id: recordId,
      channelId,
      previewId: store.previewId,
    });
    if (!row || row.excluded || isPosted(row)) return;
    const context = await this.mappings.organizationSettings();
    if (revision(store, row, context) !== expectedRevision) return;

    await this.tracking.runAs(
      db,
      store.autoPostBy,
      canPost,
      /**
       * Reuse the source re-read, revision, locked posting and payment claim of a manual approval.
       */
      async (ability) => {
        const refundsAllowed = canRefund(ability);
        if (!refundsAllowed && reviewedOrder(store, row).refunds?.length)
          return;
        await this.act(
          recordId,
          {
            channelId,
            action: 'post',
            revision: expectedRevision,
            confirmed: true,
          },
          connector,
          ability,
        );
      },
    );
  }

  /**
   * A failed refund rolls back to its savepoint and remains visible for review and retry.
   */
  private async syncRefunds(
    trx: Knex.Transaction,
    store: SalesChannel,
    orders: OrderSnapshot[],
    connector: ChannelConnector,
  ) {
    const byOrder = new Map<string, OrderSnapshot>();
    for (const order of orders) byOrder.set(order.orderId, order);
    const posted = await SalesChannelRecord.query(trx)
      .where({ channelId: store.id, excluded: false })
      .whereNotNull('invoiceId')
      .whereNotNull('paymentId')
      .whereIn('orderId', [...byOrder.keys()])
      .forUpdate();
    for (const row of posted) {
      const saved: OrderSnapshot = JSON.parse(row.snapshot);
      if (saved.sourceHash !== byOrder.get(row.orderId).sourceHash) continue;
      try {
        const reference = connector.invoiceReference(store.id, row.orderId);
        await trx.transaction(
          /**
           * Keep the credit and payment atomic without rejecting unrelated orders.
           */
          (nested) => this.refunds.automatic(nested, row, saved, reference),
        );
      } catch (error) {
        this.logger.warn(
          'Could not sync refunds on channel record ' +
            row.id +
            ': ' +
            (error instanceof ConflictException
              ? error.message
              : 'Review the refund before retrying.'),
        );
      }
    }
  }

  /**
   * Avoids disturbing reviewed rows when overlapping reads return the same order and refund evidence.
   */
  private async changedSnapshots(
    trx: Knex,
    store: SalesChannel,
    snapshots: OrderSnapshot[],
  ) {
    if (!snapshots.length || !store.previewId) return snapshots;
    const rows = await SalesChannelRecord.query(trx)
      .select('orderId', 'snapshot')
      .where({ channelId: store.id, previewId: store.previewId })
      .whereIn(
        'orderId',
        snapshots.map(
          /**
           * Restrict the read to the incoming order IDs.
           */
          (order) => order.orderId,
        ),
      );
    const previous = new Map<string, OrderSnapshot>();
    for (const row of rows) previous.set(row.orderId, JSON.parse(row.snapshot));

    return snapshots.flatMap(
      /**
       * Clear obsolete manual period warnings and preserve independently discovered refunds.
       */
      (order) => {
        const prior = previous.get(order.orderId);
        if (!prior || prior.timezone !== order.timezone) return [order];
        const trackingChanged =
          prior.customerId !== order.customerId ||
          prior.guestHash !== order.guestHash ||
          (!prior.productIds && !!order.productIds);
        // A later scan window can omit refunds discovered independently of an unchanged parent.
        if (
          prior.refundTotal > order.refundTotal &&
          (prior.orderHash ?? prior.sourceHash) ===
            (order.orderHash ?? order.sourceHash)
        )
          return trackingChanged
            ? [
                {
                  ...prior,
                  customerId: order.customerId,
                  guestHash: order.guestHash,
                  productIds: prior.productIds ?? order.productIds,
                },
              ]
            : [];
        return trackingChanged ||
          prior.outsideWindow !== order.outsideWindow ||
          prior.sourceHash !== order.sourceHash ||
          prior.refundTotal !== order.refundTotal
          ? [order]
          : [];
      },
    );
  }

  /**
   * Finds an order in the current preview only, optionally locking its posting claim.
   */
  private async record(
    db: Knex,
    store: SalesChannel,
    id: number,
    lock = false,
  ): Promise<SalesChannelRecord> {
    const query = SalesChannelRecord.query(db).where({
      channelId: store.id,
      previewId: store.previewId,
      id,
    });
    if (lock) query.forUpdate();
    const row = await query.first();
    if (!row)
      throw new NotFoundException(
        'This order is no longer in the displayed list.',
      );
    return row;
  }

  /**
   * Records the operator and database time for a posting or exclusion decision.
   */
  private actionAudit() {
    return {
      actionBy: this.cls.get<number>('userId'),
      actionAt: fn.now(0),
    };
  }

  /**
   * Validates the entire selection under lock before changing any order's exclusion state.
   */
  async bulkAction(body: ChannelBulkActionDto, connector: ChannelConnector) {
    const revisions = new Map<number, string>();
    for (const { id, revision } of body.records) revisions.set(id, revision);
    const excluded = body.action === 'exclude';
    const store = await this.tenantDb().transaction(
      /**
       * Lock the store first, as with syncing and posting, then update all reviewed rows together.
       */
      async (trx) => {
        const store = await this.activeStore(
          trx,
          connector.provider,
          body.channelId,
          true,
        );
        const selection = SalesChannelRecord.query(trx)
          .where({ channelId: store.id, previewId: store.previewId })
          .whereIn('id', [...revisions.keys()]);
        const rows = await selection
          .clone()
          .select(
            'id',
            'snapshot',
            'excluded',
            'invoiceId',
            'paymentId',
            'paymentClaim',
            'postedHash',
            'decisionVersion',
          )
          .orderBy('id')
          .forUpdate();
        if (rows.length !== body.records.length)
          throw new ConflictException(
            'Some orders are no longer in the displayed list. Refresh and try again.',
          );
        const context = await this.mappings.organizationSettings();
        for (const row of rows) {
          if (isPosted(row))
            throw new ConflictException('Posted sales cannot be excluded.');
          if (
            !!row.excluded === excluded ||
            revision(store, row, context) !== revisions.get(row.id)
          )
            throw new ConflictException(
              'The selected orders have changed. Review your selection and try again.',
            );
        }
        await selection.clone().patch({ ...this.actionAudit(), excluded });
        await selection.increment('decisionVersion', 1);
        return store;
      },
    );
    if (!excluded && store.autoPostBy)
      await connector.requestAutoPost(store.id, {
        recordIds: [...revisions.keys()],
      });
    return store.id;
  }

  /**
   * Applies a reviewed order decision while protecting the provider's source and payment identities.
   */
  async act(
    id: number,
    body: ChannelActionDto,
    connector: ChannelConnector,
    ability: Ability,
  ) {
    if (body.action === 'post' && !canPost(ability))
      throw new ForbiddenException(
        'Creating invoices and payments requires both permissions.',
      );
    if (body.action === 'undo') {
      if (!canUndoPosting(ability, [])) throw new ForbiddenException();
      if (!body.channelId || body.confirmed !== true)
        throw new BadRequestException(
          'Select the store and confirm undoing this posting.',
        );
    }
    if (body.action === 'exclude' || body.action === 'restore')
      return this.bulkAction(
        {
          channelId: body.channelId,
          action: body.action,
          records: [{ id, revision: body.revision }],
        },
        connector,
      );
    const { provider } = connector;
    const db = this.tenantDb();
    const store = await this.activeStore(db, provider, body.channelId);
    const prior = await this.record(db, store, id);
    if (body.action === 'post' && isPosted(prior)) return store.id;
    if (body.action === 'undo' && !isPosted(prior))
      throw new ConflictException('This order is no longer posted.');
    const refundAction =
      body.action === 'syncRefunds' || body.action === 'confirmRefund';
    if (refundAction && !canRefund(ability))
      throw new ForbiddenException(
        'Creating credits and recording refunds requires both permissions.',
      );
    if (body.action === 'confirmRefund' && (!body.refundDate || !body.refundId))
      throw new BadRequestException(
        'Specify the refund and actual payment date.',
      );
    if (body.confirmed !== true)
      throw new BadRequestException(
        'Confirm the sale or refund before posting.',
      );
    const fresh = await connector.changedOrder(store, prior.orderId);
    await db.transaction(
      /**
       * Persist the approval, sale, payment and durable import claim together.
       */
      async (trx) => {
        const current = await this.activeStore(trx, provider, store.id, true);
        checkVersion(current, store.version);
        const row = await this.record(trx, current, id, true);
        if (body.action === 'post' && isPosted(row)) return;
        const context = await this.mappings.resolve(
          trx,
          savedMappings(current),
          connector.rules,
        );
        const claims = isPosted(row)
          ? await SalesChannelRefund.query(trx)
              .where({ recordId: row.id })
              .orderBy('id')
              .forUpdate()
          : [];
        if (revision(current, row, context, claims) !== body.revision) {
          // Accept an exact retry only when the selected payment was the sole change.
          const previousClaims =
            body.action === 'confirmRefund' &&
            claims.map(
              /**
               * Reconstruct this claim as it appeared before payment confirmation.
               */
              (claim) =>
                claim.refundId === body.refundId &&
                claim.paymentDate === body.refundDate
                  ? { ...claim, refundPaymentId: null }
                  : claim,
            );
          if (
            !previousClaims ||
            revision(current, row, context, previousClaims) !== body.revision
          )
            throw new ConflictException(
              'This review is out of date. Sync orders again.',
            );
        }
        const snapshot = reviewedOrder(current, row);
        if (body.action === 'undo') {
          if (!canUndoPosting(ability, claims)) throw new ForbiddenException();
          if (snapshot.sourceHash !== fresh.sourceHash)
            throw new ConflictException(
              'The store order changed. Sync orders and review the posting again.',
            );
          await this.undo.undo(trx, row, snapshot, claims, connector, context);
          await SalesChannelRecord.query(trx)
            .where({ id, channelId: current.id })
            .patch({
              ...this.actionAudit(),
              invoiceId: null,
              paymentId: null,
              paymentClaim: null,
              postedHash: null,
              postedDocumentHash: null,
              decisionVersion: row.decisionVersion + 1,
              excluded: true,
            });
          return;
        }
        if (refundAction) {
          if (!row.invoiceId || snapshot.sourceHash !== fresh.sourceHash)
            throw new ConflictException(
              'Sync the order and check its original payment first.',
            );
          await this.refunds.apply(
            trx,
            row,
            snapshot,
            connector.invoiceReference(current.id, row.orderId),
            body.action === 'confirmRefund'
              ? { refundId: body.refundId, refundDate: body.refundDate }
              : undefined,
          );
          return;
        }
        if (snapshot.refunds?.length && !canRefund(ability))
          throw new ForbiddenException(
            'Creating credits and recording refunds requires both permissions.',
          );
        if (
          row.excluded ||
          snapshot.sourceHash !== fresh.sourceHash ||
          (snapshot.customerId && snapshot.guestHash !== fresh.guestHash)
        )
          throw new ConflictException(
            'The order is excluded or has changed. Sync orders again and review the order.',
          );
        // The register can gain another order without invalidating this order's revision.
        if (snapshot.transactionId) {
          const duplicate = await SalesChannelRecord.query(trx)
            .select('id')
            .where({ channelId: current.id, previewId: current.previewId })
            .whereNot('id', row.id)
            .where(
              SalesChannelRecord.transactionIdExpression(),
              snapshot.transactionId,
            )
            .first();
          if (duplicate)
            throw new ConflictException(
              'Multiple orders share the same payment reference.',
            );
        }
        if (current.productTrackingEnabled)
          context.productItems = await this.products.linkedItems(
            trx,
            current.id,
            [snapshot],
            'post',
          );
        const { issues, sale } = planOrder(
          snapshot,
          context,
          connector.invoiceReference(current.id, row.orderId),
        );
        if (issues.length) throw new ConflictException(issues.join(' '));
        const paymentClaim = connector.transactionClaim(sale.transactionId);
        if (
          await SalesChannelRecord.query(trx)
            .select('id')
            .findOne({ paymentClaim })
        )
          throw new ConflictException(
            'This payment has already been imported.',
          );
        const links = await this.posting.post(sale, trx);
        const postedDocumentHash = await this.undo.documentHash(trx, links);
        const postedHash = current.productTrackingEnabled
          ? trackedSaleHash(snapshot)
          : snapshot.financialHash;
        if (snapshot.refunds?.length) {
          Object.assign(row, links, { postedHash });
          await this.refunds.apply(trx, row, snapshot, sale.reference);
        }
        await SalesChannelRecord.query(trx)
          .where({ id, channelId: current.id })
          .patch({
            ...this.actionAudit(),
            ...links,
            paymentClaim,
            postedHash,
            postedDocumentHash,
            decisionVersion: row.decisionVersion + 1,
          });
      },
    );
    return store.id;
  }
}
