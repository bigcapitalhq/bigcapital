import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Knex } from 'knex';
import { fn, ref, type FunctionBuilder } from 'objection';
import { Item } from '@/modules/Items/models/Item';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { SalesChannelStock } from '@/modules/SalesChannels/models/SalesChannelStock';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { WooCommerceClient, type WooStockTarget } from './WooCommerce.client';
import { WooCommerceCredentialsService } from './WooCommerceCredentials.service';

const batchSize = 25;
const inventory = { type: 'inventory', active: true, sellable: true };
const nonSpace = '[^[:space:]]';
// Mirror the client's full-name comparison, including whitespace from imported item lists.
const normalizedName = fn.lower(
  fn('REGEXP_REPLACE', ref('name'), '^[[:space:]]+|[[:space:]]+$', ''),
);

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

  /**
   * Resolves credentials and current balances in the worker's tenant context.
   */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly tenancy: TenancyContext,
    private readonly secrets: WooCommerceCredentialsService,
    private readonly client: WooCommerceClient,
  ) {}

  /**
   * Selects changed inventory by unique SKU, or by unique name for items without a code.
   */
  private pending(store: SalesChannel) {
    const db = this.tenantDb();
    const uniqueCodes = Item.query(db)
      .min('id')
      .where(inventory)
      .where('code', 'regexp', nonSpace)
      .groupBy('code')
      .having(fn.count(ref('id')), '=', 1);
    const uniqueNames = Item.query(db)
      .min('id')
      .where(inventory)
      .where('name', 'regexp', nonSpace)
      .groupBy(normalizedName)
      .having(fn.count(ref('id')), '=', 1);

    // Only compare against this connection's most recent opt-in.
    const checkpoints = SalesChannelStock.query(db)
      .where({ channelId: store.id, stockSyncVersion: store.stockSyncVersion })
      .as('s');
    return Item.query(db)
      .alias('i')
      .leftJoin(checkpoints, 's.itemId', 'i.id')
      .where(
        /**
         * Duplicate item codes must never be resolved by picking one of their names.
         */
        (eligible) =>
          eligible.whereIn('i.id', uniqueCodes).orWhere(
            /**
             * Only uncoded items can qualify on their name alone.
             */
            (uncoded) =>
              uncoded
                .where(fn.coalesce(ref('i.code'), ''), 'not regexp', nonSpace)
                .whereIn('i.id', uniqueNames),
          ),
      )
      .whereNotNull('i.quantityOnHand')
      .where(
        /**
         * A scheduled scan never corrects WooCommerce-only changes to an already published balance.
         */
        (changes) =>
          changes
            .whereNull('s.itemId')
            .orWhere(
              ref('s.sku').castTo('BINARY'),
              '<>',
              fn.coalesce(ref('i.code'), ''),
            )
            // A null checkpoint name means the last SKU match is independent of renames.
            .orWhere(
              ref('s.itemName').castTo('BINARY'),
              '<>',
              fn.coalesce(ref('i.name'), ''),
            )
            .orWhere(
              's.quantity',
              '<>',
              fn('GREATEST', 0, fn('FLOOR', ref('i.quantityOnHand'))),
            )
            .orWhere('s.retryAt', '<=', fn.now(0)),
      )
      .select('i.id', 'i.code', 'i.name', 'i.quantityOnHand')
      .orderBy('i.id')
      .limit(batchSize);
  }

  /**
   * Stops an in-flight batch when the connection or its settings change.
   */
  private async current(store: SalesChannel): Promise<boolean> {
    const match = await SalesChannel.query(this.tenantDb())
      .select('id')
      .where({
        id: store.id,
        version: store.version,
        status: 'connected',
        stockSyncVersion: store.stockSyncVersion,
      })
      .whereNotNull('credentials')
      .first();
    return !!match;
  }

  /**
   * Rechecks the balance and prevents a name match from claiming another item's SKU.
   */
  private async canWrite(
    store: SalesChannel,
    balance: StockBalance,
    target: WooStockTarget,
  ): Promise<boolean | 'unmatched'> {
    const items = await Item.query(this.tenantDb())
      .where(inventory)
      .where(
        /**
         * Include other eligible items that could claim the same store product.
         */
        (candidates) => {
          candidates.where('id', balance.itemId);
          if (balance.sku.trim()) candidates.orWhere('code', balance.sku);
          if (target.matchedBy === 'name') {
            candidates.orWhere(normalizedName, fn.lower(balance.name.trim()));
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

  /**
   * Sends one bounded batch and signals when the queue should continue with another.
   */
  async sync(channelId: number): Promise<boolean> {
    const db = this.tenantDb();
    const store = await SalesChannel.query(db).findOne({
      id: channelId,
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
      const balance: StockBalance = {
        itemId: item.id,
        sku: item.code ?? '',
        name: item.name ?? '',
        quantity: Math.max(0, Math.floor(item.quantityOnHand)),
      };
      let retryAt: FunctionBuilder | null = null;
      let itemName: string | null = balance.name;
      try {
        const result = await this.client.syncStock(
          store.storeUrl,
          credentials,
          { sku: balance.sku, name: balance.name },
          balance.quantity,
          /**
           * Ignore superseded balances or an opt-out during the store lookup.
           */
          (target) => this.canWrite(store, balance, target),
        );
        if (result === 'stale') continue;
        if (result === 'sku') itemName = null;
        // Recheck unmatched items daily or as soon as their name, code or balance changes.
        if (result === 'unmatched')
          retryAt = fn('ADDTIME', fn.now(0), '24:00:00');
      } catch {
        // Never mark a failed write as published or let one SKU block the rest of the catalog.
        retryAt = fn('ADDTIME', fn.now(0), '00:01:00');
        failures++;
      }
      await SalesChannelStock.query(db)
        .insert({
          channelId: store.id,
          stockSyncVersion: store.stockSyncVersion,
          itemId: balance.itemId,
          sku: balance.sku,
          itemName,
          quantity: balance.quantity,
          retryAt,
        })
        .onConflict(SalesChannelStock.idColumn)
        .merge();
    }
    if (failures)
      this.logger.warn(
        `WooCommerce stock sync will retry ${failures} failed item(s).`,
      );
    if (!(await this.current(store))) return false;
    // A movement can arrive while the unique job is active and its duplicate is coalesced.
    // Even a full batch of deferred failures can have eligible items behind it.
    return !!(await this.pending(store).first());
  }
}
