import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Knex } from 'knex';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { WooCommerceClient, type WooStockTarget } from './WooCommerce.client';
import { WooCommerceCredentialsService } from './WooCommerceCredentials.service';

const batchSize = 25;
const inventory = { type: 'inventory', active: true, sellable: true };
// Mirror the client's full-name comparison, including whitespace from imported item lists.
const normalizedName =
  "LOWER(REGEXP_REPLACE(??, '^[[:space:]]+|[[:space:]]+$', ''))";

interface StockBalance {
  itemId: number;
  sku: string;
  name: string;
  quantity: number;
}

/** Publishes only new Bigcapital balances, preserving store-only changes between movements. */
@Injectable()
export class WooCommerceStockService {
  private readonly logger = new Logger(WooCommerceStockService.name);

  /** Resolves credentials and current balances in the worker's tenant context. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly tenancy: TenancyContext,
    private readonly secrets: WooCommerceCredentialsService,
    private readonly client: WooCommerceClient,
  ) {}

  /** Selects changed inventory by unique SKU, or by unique name for items without a code. */
  private pending(store: SalesChannel) {
    const db = this.tenantDb();
    const uniqueCodes = db('items')
      .min('id')
      .where(inventory)
      .whereRaw("?? REGEXP '[^[:space:]]'", ['code'])
      .groupBy('code')
      .havingRaw('COUNT(*) = 1');
    const uniqueNames = db('items')
      .min('id')
      .where(inventory)
      .whereRaw("?? REGEXP '[^[:space:]]'", ['name'])
      .groupByRaw(normalizedName, ['name'])
      .havingRaw('COUNT(*) = 1');

    return db('items as i')
      .leftJoin(
        'sales_channel_stock as s',
        /** Only compare against this connection's most recent opt-in. */
        (join) => {
          join
            .on('s.itemId', 'i.id')
            .andOnVal('s.channelId', store.id)
            .andOnVal('s.stockSyncVersion', store.stockSyncVersion);
        },
      )
      .where(
        /** Duplicate item codes must never be resolved by picking one of their names. */
        (eligible) =>
          eligible.whereIn('i.id', uniqueCodes).orWhere(
            /** Only uncoded items can qualify on their name alone. */
            (uncoded) =>
              uncoded
                .whereRaw("COALESCE(??, '') NOT REGEXP '[^[:space:]]'", [
                  'i.code',
                ])
                .whereIn('i.id', uniqueNames),
          ),
      )
      .whereNotNull('i.quantityOnHand')
      .where(
        /** A scheduled scan never corrects WooCommerce-only changes to an already published balance. */
        (changes) =>
          changes
            .whereNull('s.itemId')
            .orWhereRaw("BINARY ?? <> BINARY COALESCE(??, '')", [
              's.sku',
              'i.code',
            ])
            // A null checkpoint name means the last SKU match is independent of renames.
            .orWhereRaw("BINARY ?? <> BINARY COALESCE(??, '')", [
              's.itemName',
              'i.name',
            ])
            .orWhereRaw('?? <> GREATEST(0, FLOOR(??))', [
              's.quantity',
              'i.quantityOnHand',
            ])
            .orWhere('s.retryAt', '<=', db.fn.now()),
      )
      .select<StockBalance[]>(
        'i.id as itemId',
        db.raw("COALESCE(??, '') AS ??", ['i.code', 'sku']),
        db.raw("COALESCE(??, '') AS ??", ['i.name', 'name']),
        'i.quantityOnHand as quantity',
      )
      .orderBy('i.id')
      .limit(batchSize);
  }

  /** Stops an in-flight batch when the connection or its settings change. */
  private async current(store: SalesChannel): Promise<boolean> {
    const match = await this.tenantDb()('sales_channels')
      .where({
        id: store.id,
        version: store.version,
        status: 'connected',
        stockSyncVersion: store.stockSyncVersion,
      })
      .whereNotNull('credentials')
      .first('id');
    return !!match;
  }

  /** Rechecks the balance and prevents a name match from claiming another item's SKU. */
  private async canWrite(
    store: SalesChannel,
    balance: StockBalance,
    target: WooStockTarget,
  ): Promise<boolean | 'unmatched'> {
    const items = await this.tenantDb()('items')
      .where(inventory)
      .where(
        /** Include other eligible items that could claim the same store product. */
        (candidates) => {
          candidates.where('id', balance.itemId);
          if (balance.sku.trim()) candidates.orWhere('code', balance.sku);
          if (target.matchedBy === 'name') {
            candidates.orWhereRaw(normalizedName + ' = LOWER(?)', [
              'name',
              balance.name.trim(),
            ]);
            if (target.sku.trim()) candidates.orWhere('code', target.sku);
          }
        },
      )
      .select('id', 'code', 'name', 'quantityOnHand')
      .limit(2);
    if (items.length > 1) return 'unmatched';
    const [item] = items;
    return (
      item?.id === balance.itemId &&
      (item.code ?? '') === balance.sku &&
      (target.matchedBy === 'sku' || item.name === balance.name) &&
      item.quantityOnHand != null &&
      Math.max(0, Math.floor(item.quantityOnHand)) === balance.quantity &&
      this.current(store)
    );
  }

  /** Sends one bounded batch and signals when the queue should continue with another. */
  async sync(): Promise<boolean> {
    const db = this.tenantDb();
    const store = await SalesChannel.query(db).findOne({
      provider: 'woocommerce',
      status: 'connected',
    });
    if (!store?.credentials || store.stockSyncVersion == null) return false;
    const items = await this.pending(store);
    if (!items.length) return false;
    const credentials = this.secrets.decryptStore(
      store,
      this.tenancy.getOrganizationId(),
    );
    let failures = 0;
    for (const item of items) {
      if (!(await this.current(store))) return false;
      const quantity = Math.max(0, Math.floor(item.quantity));
      const balance = { ...item, quantity };
      let retryAt: Knex.Raw | null = null;
      let itemName: string | null = item.name;
      try {
        const result = await this.client.syncStock(
          store.storeUrl,
          credentials,
          { sku: item.sku, name: item.name },
          quantity,
          /** Ignore superseded balances or an opt-out during the store lookup. */
          (target) => this.canWrite(store, balance, target),
        );
        if (result === 'stale') continue;
        if (result === 'sku') itemName = null;
        // Recheck unmatched items daily or as soon as their name, code or balance changes.
        if (result === 'unmatched')
          retryAt = db.raw('DATE_ADD(NOW(), INTERVAL 1 DAY)');
      } catch {
        // Never mark a failed write as published or let one SKU block the rest of the catalog.
        retryAt = db.raw('DATE_ADD(NOW(), INTERVAL 1 MINUTE)');
        failures++;
      }
      await db('sales_channel_stock')
        .insert({
          channelId: store.id,
          stockSyncVersion: store.stockSyncVersion,
          itemId: item.itemId,
          sku: item.sku,
          itemName,
          quantity,
          retryAt,
        })
        .onConflict(['channelId', 'itemId'])
        .merge();
    }
    if (failures)
      this.logger.warn(
        `WooCommerce stock sync will retry ${failures} failed item(s).`,
      );
    // A movement can arrive while the unique job is active and its duplicate is coalesced.
    if (failures === items.length || !(await this.current(store))) return false;
    return items.length === batchSize || !!(await this.pending(store).first());
  }
}
