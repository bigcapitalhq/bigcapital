import { Inject, Injectable, Logger } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { fn, ref, type FunctionBuilder } from 'objection';
import { Item } from '@/modules/Items/models/Item';
import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';
import type {
  ChannelStockBalance,
  ChannelStockResult,
  ChannelStockTarget,
} from '@/modules/SalesChannels/ChannelStockProvider';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { SalesChannelStock } from '@/modules/SalesChannels/models/SalesChannelStock';
import { assertChannelProvider } from '@/modules/SalesChannels/utils/ChannelSettings.utils';

const batchSize = 25;
const inventory = { type: 'inventory', active: true, sellable: true };
const nonSpace = '[^[:space:]]';
// Mirror the connector's full-name comparison, including whitespace from imported item lists.
const normalizedName = fn.lower(
  fn('REGEXP_REPLACE', ref('name'), '^[[:space:]]+|[[:space:]]+$', ''),
);

/** Publishes only new Bigcapital balances, preserving store-only changes between movements. */
@Injectable()
export class ChannelStockService {
  private readonly logger = new Logger(ChannelStockService.name);

  /**
   * Resolves opted-in connections and current balances in the worker's tenant context.
   */
  constructor(
    @Inject(Item.name)
    private readonly itemModel: TenantModelProxy<typeof Item>,

    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,

    @Inject(SalesChannelStock.name)
    private readonly salesChannelStockModel: TenantModelProxy<
      typeof SalesChannelStock
    >,
  ) {}

  /**
   * Selects changed inventory by unique SKU, or by unique name for items without a code.
   */
  private pending(store: SalesChannel) {
    const uniqueCodes = this.itemModel()
      .query()
      .min('id')
      .where(inventory)
      .where('code', 'regexp', nonSpace)
      .groupBy('code')
      .having(fn.count(ref('id')), '=', 1);
    const uniqueNames = this.itemModel()
      .query()
      .min('id')
      .where(inventory)
      .where('name', 'regexp', nonSpace)
      .groupBy(normalizedName)
      .having(fn.count(ref('id')), '=', 1);

    // Only compare against this connection's most recent opt-in.
    const checkpoints = this.salesChannelStockModel()
      .query()
      .where({ channelId: store.id, stockSyncVersion: store.stockSyncVersion })
      .as('s');
    return this.itemModel()
      .query()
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
         * A scheduled scan never corrects remote-only changes to an already published balance.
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
    const match = await this.salesChannelModel()
      .query()
      .select('id')
      .where({
        id: store.id,
        provider: store.provider,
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
    balance: ChannelStockBalance,
    target: ChannelStockTarget,
  ): Promise<boolean | 'unmatched'> {
    const items = await this.itemModel()
      .query()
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

  /** Record the observed balance and defer only the item that failed or had no safe match. */
  private async checkpoint(
    store: SalesChannel,
    balance: ChannelStockBalance,
    result: Exclude<ChannelStockResult, 'stale'> | 'failed',
  ) {
    let retryAt: FunctionBuilder | null = null;
    // Recheck unmatched items daily or as soon as their name, code or balance changes.
    if (result === 'unmatched') retryAt = fn('ADDTIME', fn.now(0), '24:00:00');
    if (result === 'failed') retryAt = fn('ADDTIME', fn.now(0), '00:01:00');
    const checkpoints = this.salesChannelStockModel();
    await checkpoints
      .query()
      .insert({
        channelId: store.id,
        stockSyncVersion: store.stockSyncVersion,
        itemId: balance.itemId,
        sku: balance.sku,
        itemName: result === 'sku' ? null : balance.name,
        quantity: balance.quantity,
        retryAt,
      })
      .onConflict(checkpoints.idColumn)
      .merge();
  }

  /**
   * Sends one bounded batch and signals when the queue should continue with another.
   */
  async sync(connector: ChannelConnector, channelId: number): Promise<boolean> {
    if (!connector.capabilities.stockSync || !connector.stock) return false;
    const store = await this.salesChannelModel().query().findOne({
      id: channelId,
      provider: connector.provider,
      status: 'connected',
    });
    if (!store?.credentials || store.stockSyncVersion == null) return false;
    assertChannelProvider(store, connector.provider);
    const items = await this.pending(store);
    if (!items.length) return false;
    const publish = connector.stock.createPublisher(store);
    let failures = 0;
    for (const item of items) {
      if (!(await this.current(store))) return false;
      const balance: ChannelStockBalance = {
        itemId: item.id,
        sku: item.code ?? '',
        name: item.name ?? '',
        quantity: Math.max(0, Math.floor(item.quantityOnHand)),
      };
      let result: ChannelStockResult | 'failed';
      try {
        result = await publish(
          balance,
          /**
           * Ignore superseded balances or an opt-out during the store lookup.
           */
          (target) => this.canWrite(store, balance, target),
        );
      } catch {
        // Never mark a failed write as published or let one SKU block the rest of the catalog.
        result = 'failed';
        failures++;
      }
      if (result !== 'stale') await this.checkpoint(store, balance, result);
    }
    if (failures)
      this.logger.warn(
        `${connector.rules.name} stock sync will retry ${failures} failed item(s).`,
      );
    if (!(await this.current(store))) return false;
    // A movement can arrive while the unique job is active and its duplicate is coalesced.
    // Even a full batch of deferred failures can have eligible items behind it.
    return !!(await this.pending(store).first());
  }
}
