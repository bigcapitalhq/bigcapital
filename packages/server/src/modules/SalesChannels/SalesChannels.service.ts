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
import { UniqueViolationError } from 'objection';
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
  ChannelContext,
  OrderSnapshot,
} from './ChannelOrderPreview';
import { SalesChannel, SalesChannelProvider } from './models/SalesChannel';
import { SalesChannelRecord } from './models/SalesChannelRecord';
import { ShopifyConnectionService } from './providers/shopify/ShopifyConnection.service';
import { ShopifyOrdersClient } from './providers/shopify/ShopifyOrders.client';
import { snapshotOrder } from './WooOrderPreview';
import {
  WooCommerceClient,
  WooCommerceCredentialsService,
  WooRefund,
} from './providers/woocommerce';

interface RegisterRow extends SalesChannelRecord {
  invoiceReference: string | null;
  paymentReference: string | null;
  paidAmount: number | null;
  paymentAmount: number | null;
  allocatedAmount: number | null;
  deliveredAt: Date | null;
}

/** Names the invoice by immutable source ID, independent of the store's current label. */
function invoiceReference(store: SalesChannel, orderId: string) {
  if (store.provider === 'shopify')
    return (
      'Shopify ' + store.id + ' #' + orderId.replace('gid://shopify/Order/', '')
    );
  return 'WooCommerce ' + store.id + ' #' + orderId;
}

/** Scopes Shopify claims to the permanent channel and preserves all existing Woo claims. */
function transactionClaim(store: SalesChannel, transactionId: string) {
  return store.provider === 'shopify'
    ? fingerprint(store.provider, store.id, transactionId)
    : fingerprint(store.provider, transactionId);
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
function checkVersion(store: SalesChannel | undefined, expected: number) {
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
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
    private readonly client: WooCommerceClient,
    private readonly secrets: WooCommerceCredentialsService,
    private readonly mappings: ChannelMappingsService,
    private readonly posting: ChannelPostingService,
    private readonly authorization: WooCommerceAuthorizationService,
    private readonly shopify: ShopifyConnectionService,
    private readonly shopifyOrders: ShopifyOrdersClient,
  ) {}

  /** Authenticates the tenant and store identity together with the encrypted keys. */
  private keyContext(url: string) {
    return JSON.stringify([
      this.tenancy.getOrganizationId(),
      'woocommerce',
      url,
    ]);
  }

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
    provider: SalesChannelProvider = 'woocommerce',
  ): Promise<SalesChannelDto> {
    const db = this.tenantDb();
    const store = await this.store(db, provider);
    const mappings = savedMappings(store);
    const context = await this.mappings.resolve(db, mappings, provider);
    const shopify = provider === 'shopify';
    const installationUrl = shopify
      ? this.shopify.installationUrl()
      : undefined;
    const result: SalesChannelDto = {
      provider,
      installationUrl,
      timezone: shopify ? context.timezone : 'UTC',
      configured: shopify
        ? this.shopify.isConfigured()
        : this.secrets.isConfigured(),
      authorizationAvailable: shopify
        ? !!installationUrl
        : this.authorization.available(),
      canPost: canPost && (!shopify || this.shopify.postingEnabled()),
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
    for (const row of rows) {
      const snapshot: OrderSnapshot = JSON.parse(row.snapshot);
      snapshots.push(snapshot);
      if (row.invoiceId) continue;
      const reference = invoiceReference(store, row.orderId);
      const transaction = paymentReference(snapshot, reference);
      references.push(reference);
      if (transaction) {
        references.push(transaction);
        claims.push(transactionClaim(store, transaction));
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
      const reference = invoiceReference(store, row.orderId);
      const transaction = paymentReference(snapshot, reference);
      const duplicate =
        existing.has(reference) ||
        existing.has(transaction) ||
        claimed.has(transactionClaim(store, transaction));
      result.records.push(
        this.present(store, row, snapshot, context, duplicate),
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
  ): ChannelRecordDto {
    let issues = [...snapshot.issues];
    let status: ChannelRecordDto['status'];
    const reference = invoiceReference(store, row.orderId);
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
      const waiting =
        store.provider === 'shopify'
          ? ['PENDING', 'AUTHORIZED'].includes(snapshot.sourceStatus)
          : ['pending', 'on-hold', 'checkout-draft'].includes(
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
      taxLabels: snapshot.taxLabels,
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
    const current = await this.store(this.tenantDb(), 'woocommerce');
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
    if (current)
      return this.updateVersion('woocommerce', body.version, settings);
    try {
      await SalesChannel.query(db).insert({
        provider: 'woocommerce',
        ...settings,
      });
    } catch (error) {
      if (error instanceof UniqueViolationError)
        throw new ConflictException('This workspace already has a store.');
      throw error;
    }
  }

  /** Applies a configuration change once, invalidating all pending approvals. */
  private async updateVersion(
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
    provider: SalesChannelProvider = 'woocommerce',
  ) {
    if (provider === 'shopify' && status === 'disconnected')
      return this.shopify.disconnect(version);
    const store = await this.store(this.tenantDb(), provider);
    checkVersion(store, version);
    if (!store?.credentials)
      throw new ConflictException('Reconnect the store with a valid key.');
    await this.updateVersion(provider, version, {
      status,
      ...(status === 'disconnected' && { credentials: null }),
    });
  }

  /** Accepts only existing, compatible accounting targets in this tenant. */
  async saveMappings(
    body: ChannelMappingsDto,
    provider: SalesChannelProvider = 'woocommerce',
  ) {
    const db = this.tenantDb();
    checkVersion(await this.activeStore(db, provider), body.version);
    const { mappingIssues } = await this.mappings.resolve(db, body, provider);
    if (mappingIssues.length)
      throw new BadRequestException(mappingIssues.join(' '));
    await this.updateVersion(provider, body.version, {
      mappings: JSON.stringify(body),
    });
  }

  /** Reads a complete channel preview in the provider's calendar before acquiring any locks. */
  private async scan(store: SalesChannel, body: ChannelPreviewDto) {
    const metadata = await this.tenancy.getTenantMetadata();
    const timezone = metadata.timezone || 'UTC';
    if (store.provider === 'shopify') {
      const window = previewWindow(body, timezone);
      const session = await this.shopify.session(store);
      return this.shopifyOrders.scan(session, window, timezone);
    }
    return this.scanWooCommerce(store, previewWindow(body), timezone);
  }

  /** Scans both WooCommerce streams and fetches parents of refunds on older orders. */
  private async scanWooCommerce(
    store: SalesChannel,
    { from, to }: ReturnType<typeof previewWindow>,
    timezone: string,
  ) {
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
    return orders.map(
      /** Preserve refund evidence even if the parent order reports an older state. */
      (order) =>
        snapshotOrder(order, byOrder.get(order.id) ?? [], timezone, {
          from,
          to,
        }),
    );
  }

  /** Replaces the visible preview atomically and retains claims from every earlier run. */
  async preview(
    body: ChannelPreviewDto,
    provider: SalesChannelProvider = 'woocommerce',
  ) {
    const db = this.tenantDb();
    const store = await this.activeStore(db, provider);
    const snapshots = await this.scan(store, body);
    const transactions = new Set<string>();
    const duplicates = new Set<string>();
    for (const { transactionId } of snapshots) {
      if (transactionId && transactions.has(transactionId))
        duplicates.add(transactionId);
      transactions.add(transactionId);
    }
    for (const snapshot of snapshots) {
      if (duplicates.has(snapshot.transactionId))
        snapshot.issues.push(
          'Multiple orders share the same payment reference.',
        );
    }
    const previewId = randomUUID();
    await db.transaction(
      /** Serialize snapshot replacement with approvals, disconnects and other scans. */
      async (trx) => {
        const current = await this.activeStore(trx, provider, true);
        checkVersion(current, store.version);
        if (current.previewId !== store.previewId)
          throw new ConflictException('A newer preview has already finished.');
        for (const snapshot of snapshots) {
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
          .patch({ previewId, lastSyncAt: trx.fn.now() });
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

  /** Revalidates the original provider order before entering the tenant posting transaction. */
  private async currentSourceHash(store: SalesChannel, orderId: string) {
    if (store.provider === 'shopify') {
      const session = await this.shopify.session(store);
      const { timezone } = await this.tenancy.getTenantMetadata();
      const current = await this.shopifyOrders.read(
        session,
        orderId,
        timezone || 'UTC',
      );
      if (current.orderId !== orderId || current.issues.length)
        throw new ConflictException(
          'The order needs review. Refresh the preview.',
        );
      return current.sourceHash;
    }
    const credentials = this.secrets.decrypt(
      store.credentials,
      this.keyContext(store.storeUrl),
    );
    return fingerprint(
      await this.client.order(store.storeUrl, credentials, orderId),
    );
  }

  /** Applies a reviewed order decision while protecting the provider's source and payment identities. */
  async act(
    id: number,
    body: ChannelActionDto,
    provider: SalesChannelProvider = 'woocommerce',
  ) {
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
      if (provider === 'shopify' && !this.shopify.postingEnabled())
        throw new ForbiddenException('Shopify posting is disabled.');
      freshHash = await this.currentSourceHash(store, prior.orderId);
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
          provider,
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
        const { issues, sale } = planOrder(
          snapshot,
          context,
          invoiceReference(current, row.orderId),
        );
        if (issues.length) throw new ConflictException(issues.join(' '));
        const paymentClaim = transactionClaim(current, sale.transactionId);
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
