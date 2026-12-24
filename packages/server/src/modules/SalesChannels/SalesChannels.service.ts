import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../Tenancy/TenancyDB/TenancyDB.constants';
import {
  ChannelActionDto,
  ChannelMappingsDto,
  ChannelPreviewDto,
  ChannelRecordDto,
  ChannelStatusDto,
  SalesChannelDto,
} from './SalesChannel.dto';
import { ChannelPostingService } from './ChannelPosting.service';
import { ChannelMappingsService } from './ChannelMappings.service';
import { paymentReference } from './ChannelPayments';
import {
  fingerprint,
  planOrder,
  ChannelContext,
  OrderSnapshot,
} from './ChannelOrderPreview';
import { SalesChannel, SalesChannelProvider } from './models/SalesChannel';
import { SalesChannelRecord } from './models/SalesChannelRecord';
import type { ChannelConnector } from './ChannelConnector';

interface RegisterRow extends SalesChannelRecord {
  invoiceReference: string | null;
  paymentReference: string | null;
  paidAmount: number | null;
  paymentAmount: number | null;
  allocatedAmount: number | null;
  deliveredAt: Date | null;
}

/** Binds each review decision to this exact snapshot, configuration and preview. */
function revision(
  store: SalesChannel,
  record: SalesChannelRecord,
  context: ChannelContext,
): string {
  return fingerprint(
    store.version,
    store.previewId,
    record.id,
    record.snapshot,
    !!record.excluded,
    context.currency,
    context.timezone,
  );
}

/** Disallows stale settings writes from other tabs or in-flight requests. */
export function checkVersion(
  store: SalesChannel | undefined,
  expected: number,
) {
  if ((store?.version ?? 0) !== expected)
    throw new ConflictException(
      'Store settings changed. Refresh the channel and try again.',
    );
}

/** Returns a typed mapping version without exposing the stored credential envelope. */
function savedMappings(store?: SalesChannel): ChannelMappingsDto | undefined {
  if (store?.mappings)
    return { ...JSON.parse(store.mappings), version: store.version };
}

@Injectable()
export class SalesChannelsService {
  /** Keeps all configuration and posting identities in the active workspace database. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly cls: ClsService,
    private readonly mappings: ChannelMappingsService,
    private readonly posting: ChannelPostingService,
  ) {}

  /** Resolves the store in a consistent lock order before any mutation. */
  private async store(
    db: Knex,
    provider: SalesChannelProvider,
    lock = false,
  ): Promise<SalesChannel | undefined> {
    const query = SalesChannel.query(db).where({ provider });
    if (lock) query.forUpdate();
    return query.first();
  }

  /** Prevents a paused, disconnected or replaced store from accepting pending work. */
  private async activeStore(
    db: Knex,
    provider: SalesChannelProvider,
    lock = false,
  ): Promise<SalesChannel> {
    const store = await this.store(db, provider, lock);
    if (store?.status !== 'connected' || !store.credentials)
      throw new ConflictException('Connect or resume the store first.');
    return store;
  }

  /** Returns a fresh projection of the latest preview against the current mappings. */
  async getChannel(
    canPost: boolean,
    connector: ChannelConnector,
  ): Promise<SalesChannelDto> {
    const { provider } = connector;
    const db = this.tenantDb();
    const store = await this.store(db, provider);
    const mappings = savedMappings(store);
    const context = await this.mappings.resolve(db, mappings, connector.rules);
    const result: SalesChannelDto = {
      ...connector.settings(context.timezone),
      canPost: canPost && connector.postingEnabled(),
      currency: context.currency,
      status: store?.status ?? 'disconnected',
      name: store?.name ?? '',
      storeUrl: store?.storeUrl ?? '',
      version: store?.version ?? 0,
      webhooksEnabled: !!store?.webhookRoute,
      ordersChanged: !!store?.pendingWebhook,
      lastSyncAt: store?.lastSyncAt?.toISOString(),
      mappings,
      records: [],
    };
    if (!store?.previewId) return result;
    const rows = await SalesChannelRecord.query(db)
      .alias('r')
      .leftJoin('sales_invoices as i', 'i.id', 'r.invoiceId')
      .leftJoin('payment_receives as p', 'p.id', 'r.paymentId')
      .leftJoin(
        'payment_receives_entries as e',
        /** Verify the exact allocation between the two linked documents. */
        (join) => {
          join.on('e.paymentReceiveId', 'p.id').andOn('e.invoiceId', 'i.id');
        },
      )
      .where({ 'r.channelId': store.id, 'r.previewId': store.previewId })
      .select(
        'r.*',
        'i.referenceNo as invoiceReference',
        'i.deliveredAt',
        'i.paymentAmount as paidAmount',
        'p.referenceNo as paymentReference',
        'p.amount as paymentAmount',
        'e.paymentAmount as allocatedAmount',
      )
      .orderBy('r.id', 'desc')
      .castTo<RegisterRow[]>();
    const references: string[] = [];
    const claims: string[] = [];
    const snapshots: OrderSnapshot[] = [];
    // A matching payment may have arrived in a different sync batch.
    const transactions = new Set<string>();
    const duplicates = new Set<string>();
    for (const row of rows) {
      const snapshot: OrderSnapshot = JSON.parse(row.snapshot);
      snapshots.push(snapshot);
      if (snapshot.transactionId && transactions.has(snapshot.transactionId))
        duplicates.add(snapshot.transactionId);
      transactions.add(snapshot.transactionId);
      if (row.invoiceId) continue;
      const reference = connector.invoiceReference(store.id, row.orderId);
      const transaction = paymentReference(snapshot, reference);
      references.push(reference);
      if (transaction) {
        references.push(transaction);
        claims.push(connector.transactionClaim(store.id, transaction));
      }
    }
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
        claimed.has(connector.transactionClaim(store.id, transaction));
      result.records.push(
        this.present(store, row, snapshot, context, duplicate, connector),
      );
    }
    return result;
  }

  /** Keeps later refunds and financial edits visible without making the sale importable again. */
  private present(
    store: SalesChannel,
    row: RegisterRow,
    snapshot: OrderSnapshot,
    context: ChannelContext,
    duplicate: boolean,
    connector: ChannelConnector,
  ): ChannelRecordDto {
    let issues = [...snapshot.issues];
    let status: ChannelRecordDto['status'];
    const reference = connector.invoiceReference(store.id, row.orderId);
    if (row.invoiceId) {
      status = 'posted';
      if (row.postedHash !== snapshot.financialHash)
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
    return {
      id: row.id,
      orderId: snapshot.orderId,
      number: snapshot.number,
      sourceStatus: snapshot.sourceStatus,
      date: snapshot.date,
      currency: snapshot.currency,
      total: snapshot.total,
      tax: snapshot.tax,
      refundTotal: snapshot.refundTotal,
      method: snapshot.method,
      transactionId: snapshot.transactionId,
      lines: snapshot.lines,
      status,
      issues,
      revision: revision(store, row, context),
      invoiceId: row.invoiceId ?? undefined,
      paymentId: row.paymentId ?? undefined,
    };
  }

  /** Applies a configuration change once, invalidating all pending approvals. */
  async updateVersion(
    provider: SalesChannelProvider,
    version: number,
    changes: Partial<SalesChannel>,
  ) {
    const count = await SalesChannel.query(this.tenantDb())
      .where({ provider, version })
      .patch({ ...changes, version: version + 1 });
    if (!count)
      throw new ConflictException(
        'Store settings changed. Refresh the channel and try again.',
      );
  }

  /** Removes credentials on disconnect while retaining the permanent duplicate checks. */
  async changeStatus(
    { version, status }: ChannelStatusDto,
    connector: ChannelConnector,
  ) {
    const { provider } = connector;
    if (status === 'disconnected' && connector.disconnect)
      return connector.disconnect(version);
    const store = await this.store(this.tenantDb(), provider);
    checkVersion(store, version);
    if (!store?.credentials)
      throw new ConflictException('Reconnect the store with a valid key.');
    await this.updateVersion(provider, version, {
      status,
      ...(status === 'disconnected' && { credentials: null }),
    });
    if (status === 'connected' && store.status === 'paused')
      await connector.requestSync?.();
  }

  /** Accepts only existing, compatible accounting targets in this tenant. */
  async saveMappings(body: ChannelMappingsDto, connector: ChannelConnector) {
    const { provider } = connector;
    const db = this.tenantDb();
    checkVersion(await this.activeStore(db, provider), body.version);
    const { mappingIssues } = await this.mappings.resolve(
      db,
      body,
      connector.rules,
    );
    if (mappingIssues.length)
      throw new BadRequestException(mappingIssues.join(' '));
    await this.updateVersion(provider, body.version, {
      mappings: JSON.stringify(body),
    });
  }

  /** Replaces the visible preview atomically and retains claims from every earlier run. */
  async preview(body: ChannelPreviewDto, connector: ChannelConnector) {
    const store = await this.activeStore(this.tenantDb(), connector.provider);
    const snapshots = await connector.scan(store, body);
    await this.savePreview(store, snapshots);
  }

  /** Commits a complete manual preview or an incremental sync together with its progress. */
  async savePreview(
    store: SalesChannel,
    snapshots: OrderSnapshot[],
    sync?: { cursor?: number; marker?: string },
  ) {
    const previewId = (sync && store.previewId) || randomUUID();
    const marker = sync ? sync.marker : store.pendingWebhook;
    await this.tenantDb().transaction(
      /** Serialize snapshot replacement with approvals, disconnects and other scans. */
      async (trx) => {
        const current = await this.activeStore(trx, store.provider, true);
        checkVersion(current, store.version);
        if (
          current.id !== store.id ||
          current.previewId !== store.previewId ||
          current.syncRevision !== store.syncRevision
        )
          throw new ConflictException(
            'A newer sync or preview has already finished.',
          );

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
  }

  /** Avoids disturbing reviewed rows when overlapping reads return the same order and refund evidence. */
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
          /** Restrict the read to the incoming order IDs. */
          (order) => order.orderId,
        ),
      );
    const previous = new Map<string, OrderSnapshot>();
    for (const row of rows) previous.set(row.orderId, JSON.parse(row.snapshot));

    return snapshots.filter(
      /** Preserve the manual reporting-period check and any independently discovered refunds on unchanged orders. */
      (order) => {
        const prior = previous.get(order.orderId);
        return (
          !prior ||
          prior.sourceHash !== order.sourceHash ||
          prior.timezone !== order.timezone ||
          prior.refundTotal < order.refundTotal
        );
      },
    );
  }

  /** Finds an order in the current preview only, optionally locking its posting claim. */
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
        'This order is no longer in the current preview.',
      );
    return row;
  }

  /** Applies a reviewed order decision while protecting the provider's source and payment identities. */
  async act(id: number, body: ChannelActionDto, connector: ChannelConnector) {
    const { provider } = connector;
    const db = this.tenantDb();
    const store = await this.activeStore(db, provider);
    const prior = await this.record(db, store, id);
    if (body.action === 'post' && prior.invoiceId) return;
    let freshHash: string;
    if (body.action === 'post') {
      if (body.confirmed !== true)
        throw new BadRequestException(
          'Confirm the sale and payment before posting.',
        );
      if (!connector.postingEnabled())
        throw new ForbiddenException(
          connector.rules.name + ' posting is disabled.',
        );
      freshHash = await connector.currentSourceHash(store, prior.orderId);
    }
    await db.transaction(
      /** Persist the approval, sale, payment and durable import claim together. */
      async (trx) => {
        const current = await this.activeStore(trx, provider, true);
        checkVersion(current, store.version);
        const row = await this.record(trx, current, id, true);
        if (row.invoiceId) {
          if (body.action === 'post') return;
          throw new ConflictException('Posted sales cannot be excluded.');
        }
        const context = await this.mappings.resolve(
          trx,
          savedMappings(current),
          connector.rules,
        );
        if (revision(current, row, context) !== body.revision)
          throw new ConflictException(
            'This review is out of date. Refresh the preview.',
          );
        const audit = {
          actionBy: this.cls.get<number>('userId'),
          actionAt: trx.fn.now(),
        };
        if (body.action !== 'post') {
          await SalesChannelRecord.query(trx)
            .where({ id })
            .patch({ ...audit, excluded: body.action === 'exclude' });
          return;
        }
        const snapshot: OrderSnapshot = JSON.parse(row.snapshot);
        if (row.excluded || snapshot.sourceHash !== freshHash)
          throw new ConflictException(
            'The order is excluded or has changed. Review a new preview.',
          );
        // The register can gain another order without invalidating this order's revision.
        if (snapshot.transactionId) {
          const duplicate = await SalesChannelRecord.query(trx)
            .select('id')
            .where({ channelId: current.id, previewId: current.previewId })
            .whereNot('id', row.id)
            .whereRaw(
              "BINARY JSON_UNQUOTE(JSON_EXTRACT(??, '$.transactionId')) = ?",
              ['snapshot', snapshot.transactionId],
            )
            .first();
          if (duplicate)
            throw new ConflictException(
              'Multiple orders share the same payment reference.',
            );
        }
        const { issues, sale } = planOrder(
          snapshot,
          context,
          connector.invoiceReference(current.id, row.orderId),
        );
        if (issues.length) throw new ConflictException(issues.join(' '));
        const paymentClaim = connector.transactionClaim(
          current.id,
          sale.transactionId,
        );
        if (
          await SalesChannelRecord.query(trx)
            .select('id')
            .findOne({ paymentClaim })
        )
          throw new ConflictException(
            'This payment has already been imported.',
          );
        const links = await this.posting.post(sale, trx);
        await SalesChannelRecord.query(trx)
          .where({ id })
          .patch({
            ...audit,
            ...links,
            paymentClaim,
            postedHash: snapshot.financialHash,
          });
      },
    );
  }
}
