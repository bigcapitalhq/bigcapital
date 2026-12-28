import { BaseModel } from '@/models/Model';

/** Tracks the last quantity and matching fields published or attempted for a store item. */
export class SalesChannelStock extends BaseModel {
  channelId: number;
  itemId: number;
  stockSyncVersion: number;
  sku: string;
  itemName: string | null;
  quantity: number;
  retryAt: Date | null;

  /**
   * Identifies the tenant's outbound stock checkpoints.
   */
  static get tableName() {
    return 'sales_channel_stock';
  }

  /**
   * A store has one checkpoint per inventory item, including across subsequent opt-ins.
   */
  static get idColumn() {
    return ['channelId', 'itemId'];
  }
}
