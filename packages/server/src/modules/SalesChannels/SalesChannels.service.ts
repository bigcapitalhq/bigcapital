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
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { TENANCY_DB_CONNECTION } from '../Tenancy/TenancyDB/TenancyDB.constants';
import {
  AuthorizeWooCommerceDto,
  FinishWooCommerceDto,
  ChannelActionDto,
  ChannelMappingsDto,
  ChannelPreviewDto,
  ChannelRecordDto,
  ChannelStatusDto,
  ConnectWooCommerceDto,
  SalesChannelDto,
} from './SalesChannel.dto';
import { WooCommerceAuthorizationService } from './WooCommerceAuthorization.service';
import { ChannelPostingService } from './ChannelPosting.service';
import { ChannelMappingsService } from './ChannelMappings.service';
import { paymentReference } from './ChannelPayments';
import {
  fingerprint,
  planOrder,
  previewWindow,
  snapshotOrder,
  ChannelContext,
  OrderSnapshot,
} from './WooOrderPreview';
import {
  WooCommerceClient,
  WooCommerceCredentialsService,
  WooRefund,
} from './providers/woocommerce';

const channels = 'sales_channels';
const records = 'sales_channel_records';
const provider = 'woocommerce';

interface Store {
  id: number;
  name: string;
  storeUrl: string;
  credentials: string;
  version: number;
  status: ChannelStatusDto['status'];
  lastSyncAt: Date | null;
  previewId: string | null;
  mappings: string | null;
}

interface StoredOrder {
  id: number;
  orderId: string;
  snapshot: string;
  excluded: boolean;
  invoiceId: number | null;
  paymentId: number | null;
  postedHash: string | null;
}

interface RegisterRow extends StoredOrder {
  invoiceReference: string | null;
  paymentReference: string | null;
  paidAmount: number | null;
  paymentAmount: number | null;
  allocatedAmount: number | null;
  deliveredAt: Date | null;
}

/** Names the invoice by immutable Woo ID, independent of the store's current label. */
function invoiceReference(channelId: number, orderId: string) {
  return 'WooCommerce ' + channelId + ' #' + orderId;
}

/** Prevents a transaction from being imported again after native documents are removed. */
function transactionClaim(transactionId: string) {
  return fingerprint(provider, transactionId);
}

/** Binds each review decision to this exact snapshot, configuration and preview. */
function revision(
  store: Store,
  record: StoredOrder,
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
function checkVersion(store: Store | undefined, expected: number) {
  if ((store?.version ?? 0) !== expected)
    throw new ConflictException(
      'Store settings changed. Refresh the channel and try again.',
    );
}

/** Returns a typed mapping version without exposing the stored credential envelope. */
function savedMappings(store?: Store): ChannelMappingsDto | undefined {
  if (store?.mappings)
    return { ...JSON.parse(store.mappings), version: store.version };
}

@Injectable()
export class SalesChannelsService {
  /** Keeps all configuration and posting identities in the active workspace database. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
    private readonly client: WooCommerceClient,
    private readonly secrets: WooCommerceCredentialsService,
    private readonly mappings: ChannelMappingsService,
    private readonly posting: ChannelPostingService,
    private readonly authorization: WooCommerceAuthorizationService,
  ) {}

  /** Authenticates the tenant and store identity together with the encrypted keys. */
  private keyContext(url: string) {
    return JSON.stringify([this.tenancy.getOrganizationId(), provider, url]);
  }

  /** Resolves the store in a consistent lock order before any mutation. */
  private async store(db: Knex, lock = false): Promise<Store | undefined> {
    const query = db(channels).where({ provider });
    if (lock) query.forUpdate();
    return query.first();
  }

  /** Prevents a paused, disconnected or replaced store from accepting pending work. */
  private async activeStore(db: Knex, lock = false): Promise<Store> {
    const store = await this.store(db, lock);
    if (store?.status !== 'connected' || !store.credentials)
      throw new ConflictException('Connect or resume the store first.');
    return store;
  }

  /** Returns a fresh projection of the latest preview against the current mappings. */
  async getChannel(canPost: boolean): Promise<SalesChannelDto> {
    const db = this.tenantDb();
    const store = await this.store(db);
    const mappings = savedMappings(store);
    const context = await this.mappings.resolve(db, mappings);
    const result: SalesChannelDto = {
      configured: this.secrets.isConfigured(),
      authorizationAvailable: this.authorization.available(),
      canPost,
      currency: context.currency,
      status: store?.status ?? 'disconnected',
      name: store?.name ?? '',
      storeUrl: store?.storeUrl ?? '',
      version: store?.version ?? 0,
      lastSyncAt: store?.lastSyncAt?.toISOString(),
      mappings,
      records: [],
    };
    if (!store?.previewId) return result;
    const rows: RegisterRow[] = await db(records + ' as r')
      .leftJoin('sales_invoices as i', 'i.id', 'r.invoiceId')
      .leftJoin('payment_receives as p', 'p.id', 'r.paymentId')
      .leftJoin('payment_receives_entries as e', {
        'e.paymentReceiveId': 'p.id',
        'e.invoiceId': 'i.id',
      })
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
      .orderBy('r.id', 'desc');
    const references: string[] = [];
    const claims: string[] = [];
    const snapshots: OrderSnapshot[] = [];
    for (const row of rows) {
      const snapshot: OrderSnapshot = JSON.parse(row.snapshot);
      snapshots.push(snapshot);
      if (row.invoiceId) continue;
      const reference = invoiceReference(store.id, row.orderId);
      const transaction = paymentReference(snapshot, reference);
      references.push(reference);
      if (transaction) {
        references.push(transaction);
        claims.push(transactionClaim(transaction));
      }
    }
    const existing = await this.posting.findDuplicateReferences(references);
    const claimed = new Set<string>();
    if (claims.length) {
      const matches = await db(records)
        .whereIn('paymentClaim', claims)
        .select('paymentClaim');
      for (const match of matches) claimed.add(match.paymentClaim);
    }
    for (const [index, row] of rows.entries()) {
      const snapshot = snapshots[index];
      const reference = invoiceReference(store.id, row.orderId);
      const transaction = paymentReference(snapshot, reference);
      const duplicate =
        existing.has(reference) ||
        existing.has(transaction) ||
        claimed.has(transactionClaim(transaction));
      result.records.push(
        this.present(store, row, snapshot, context, duplicate),
      );
    }
    return result;
  }

  /** Keeps later refunds and financial edits visible without making the sale importable again. */
  private present(
    store: Store,
    row: RegisterRow,
    snapshot: OrderSnapshot,
    context: ChannelContext,
    duplicate: boolean,
  ): ChannelRecordDto {
    let issues = [...snapshot.issues];
    let status: ChannelRecordDto['status'];
    const reference = invoiceReference(store.id, row.orderId);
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
      const waiting = ['pending', 'on-hold', 'checkout-draft'].includes(
        snapshot.sourceStatus,
      );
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

  /** Identifies the administrator and organization behind a protected approval request. */
  private approvalOwner() {
    const userId = this.cls.get<number>('userId');
    if (!userId) throw new ForbiddenException();
    return JSON.stringify([this.tenancy.getOrganizationId(), userId]);
  }

  /** Validates the intended store before redirecting the administrator to WooCommerce. */
  async authorize(body: AuthorizeWooCommerceDto) {
    const { storeUrl, name } = await this.connectionSettings(body);
    return this.authorization.start(
      { storeUrl, name, version: body.version },
      this.approvalOwner(),
    );
  }

  /** Reuses the normal connection checks only after both parties have completed the flow. */
  async finishAuthorization(body: FinishWooCommerceDto) {
    const approved = await this.authorization.finish(
      body,
      this.approvalOwner(),
    );
    if (approved) await this.connect(approved);
  }

  /** Locks reconnections to the original store and the latest channel settings. */
  private async connectionSettings(body: AuthorizeWooCommerceDto) {
    const storeUrl = this.client.normalizeStoreUrl(body.storeUrl);
    const name = body.name.trim();
    if (!name) throw new BadRequestException('Enter a store name.');
    const current = await this.store(this.tenantDb());
    checkVersion(current, body.version);
    if (current && current.storeUrl !== storeUrl)
      throw new ConflictException(
        'Reconnect the original store to preserve its order history.',
      );
    return { storeUrl, name, current };
  }

  /** Tests new credentials before atomically creating or rotating the store key. */
  async connect(body: ConnectWooCommerceDto) {
    const db = this.tenantDb();
    const { storeUrl, name, current } = await this.connectionSettings(body);
    const credentials = this.secrets.encrypt(body, this.keyContext(storeUrl));
    await this.client.probe(storeUrl, body);
    const settings = {
      name,
      storeUrl,
      credentials,
      status: 'connected' as const,
      version: body.version + 1,
    };
    if (current) return this.updateVersion(body.version, settings);
    try {
      await db(channels).insert({ provider, ...settings });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY')
        throw new ConflictException('This workspace already has a store.');
      throw error;
    }
  }

  /** Applies a configuration change once, invalidating all pending approvals. */
  private async updateVersion(version: number, changes: Partial<Store>) {
    const count = await this.tenantDb()(channels)
      .where({ provider, version })
      .update({ ...changes, version: version + 1 });
    if (!count)
      throw new ConflictException(
        'Store settings changed. Refresh the channel and try again.',
      );
  }

  /** Removes credentials on disconnect while retaining the permanent duplicate checks. */
  async changeStatus({ version, status }: ChannelStatusDto) {
    const store = await this.store(this.tenantDb());
    checkVersion(store, version);
    if (!store?.credentials)
      throw new ConflictException('Reconnect the store with a valid key.');
    await this.updateVersion(version, {
      status,
      ...(status === 'disconnected' && { credentials: null }),
    });
  }

  /** Accepts only existing, compatible accounting targets in this tenant. */
  async saveMappings(body: ChannelMappingsDto) {
    const db = this.tenantDb();
    checkVersion(await this.activeStore(db), body.version);
    const { mappingIssues } = await this.mappings.resolve(db, body);
    if (mappingIssues.length)
      throw new BadRequestException(mappingIssues.join(' '));
    await this.updateVersion(body.version, { mappings: JSON.stringify(body) });
  }

  /** Scans both source streams and fetches parents of refunds on older orders. */
  private async scan(store: Store, body: ChannelPreviewDto) {
    const { from, to } = previewWindow(body);
    const keys = this.secrets.decrypt(
      store.credentials,
      this.keyContext(store.storeUrl),
    );
    const [orders, refunds] = await Promise.all([
      this.client.orders(store.storeUrl, keys, from, to),
      this.client.refunds(store.storeUrl, keys, from, to),
    ]);
    const byOrder = new Map<number, WooRefund[]>();
    const missing = new Set<number>();
    for (const refund of refunds) {
      if (!byOrder.has(refund.parent_id)) byOrder.set(refund.parent_id, []);
      byOrder.get(refund.parent_id).push(refund);
      missing.add(refund.parent_id);
    }
    for (const order of orders) missing.delete(order.id);
    if (missing.size > 20)
      throw new BadRequestException(
        'Too many earlier orders have refunds. Select a shorter date range.',
      );
    for (const id of missing)
      orders.push(await this.client.order(store.storeUrl, keys, String(id)));
    const { timezone } = await this.tenancy.getTenantMetadata();
    const transactions = new Set<string>();
    const duplicates = new Set<string>();
    for (const order of orders) {
      if (order.transaction_id && transactions.has(order.transaction_id))
        duplicates.add(order.transaction_id);
      transactions.add(order.transaction_id);
    }
    return orders.map(
      /** Preserve refund evidence even if the parent order reports an older state. */
      (order) => {
        const snapshot = snapshotOrder(
          order,
          byOrder.get(order.id) ?? [],
          timezone || 'UTC',
          { from, to },
        );
        if (duplicates.has(order.transaction_id))
          snapshot.issues.push(
            'Multiple orders share the same payment reference.',
          );
        return snapshot;
      },
    );
  }

  /** Replaces the visible preview atomically and retains claims from every earlier run. */
  async preview(body: ChannelPreviewDto) {
    const db = this.tenantDb();
    const store = await this.activeStore(db);
    const snapshots = await this.scan(store, body);
    const previewId = randomUUID();
    await db.transaction(
      /** Serialize snapshot replacement with approvals, disconnects and other scans. */
      async (trx) => {
        const current = await this.activeStore(trx, true);
        checkVersion(current, store.version);
        if (current.previewId !== store.previewId)
          throw new ConflictException('A newer preview has already finished.');
        for (const snapshot of snapshots) {
          await trx(records)
            .insert({
              channelId: store.id,
              orderId: snapshot.orderId,
              previewId,
              snapshot: JSON.stringify(snapshot),
            })
            .onConflict(['channelId', 'orderId'])
            .merge(['snapshot', 'previewId']);
        }
        await trx(channels)
          .where({ id: store.id })
          .update({ previewId, lastSyncAt: trx.fn.now() });
      },
    );
  }

  /** Finds an order in the current preview only, optionally locking its posting claim. */
  private async record(
    db: Knex,
    store: Store,
    id: number,
    lock = false,
  ): Promise<StoredOrder> {
    const query = db(records).where({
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

  /** Revalidates the Woo order before entering the tenant posting transaction. */
  async act(id: number, body: ChannelActionDto) {
    const db = this.tenantDb();
    const store = await this.activeStore(db);
    const prior = await this.record(db, store, id);
    if (body.action === 'post' && prior.invoiceId) return;
    let freshHash: string;
    if (body.action === 'post') {
      if (body.confirmed !== true)
        throw new BadRequestException(
          'Confirm the sale and payment before posting.',
        );
      const credentials = this.secrets.decrypt(
        store.credentials,
        this.keyContext(store.storeUrl),
      );
      freshHash = fingerprint(
        await this.client.order(store.storeUrl, credentials, prior.orderId),
      );
    }
    await db.transaction(
      /** Persist the approval, sale, payment and durable import claim together. */
      async (trx) => {
        const current = await this.activeStore(trx, true);
        checkVersion(current, store.version);
        const row = await this.record(trx, current, id, true);
        if (row.invoiceId) {
          if (body.action === 'post') return;
          throw new ConflictException('Posted sales cannot be excluded.');
        }
        const context = await this.mappings.resolve(
          trx,
          savedMappings(current),
        );
        if (revision(current, row, context) !== body.revision)
          throw new ConflictException(
            'This review is out of date. Refresh the preview.',
          );
        const audit = {
          actionBy: this.cls.get('userId'),
          actionAt: trx.fn.now(),
        };
        if (body.action !== 'post') {
          await trx(records)
            .where({ id })
            .update({ ...audit, excluded: body.action === 'exclude' });
          return;
        }
        const snapshot: OrderSnapshot = JSON.parse(row.snapshot);
        if (row.excluded || snapshot.sourceHash !== freshHash)
          throw new ConflictException(
            'The order is excluded or has changed. Review a new preview.',
          );
        const { issues, sale } = planOrder(
          snapshot,
          context,
          invoiceReference(current.id, row.orderId),
        );
        if (issues.length) throw new ConflictException(issues.join(' '));
        const paymentClaim = transactionClaim(sale.transactionId);
        if (await trx(records).where({ paymentClaim }).first('id'))
          throw new ConflictException(
            'This payment has already been imported.',
          );
        const links = await this.posting.post(sale, trx);
        await trx(records)
          .where({ id })
          .update({
            ...audit,
            ...links,
            paymentClaim,
            postedHash: snapshot.financialHash,
          });
      },
    );
  }
}
