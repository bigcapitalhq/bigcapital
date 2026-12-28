import { BaseModel } from '@/models/Model';

/** Links one store's product or variation to an item in the current workspace. */
export class SalesChannelProduct extends BaseModel {
  channelId: number;
  productId: string;
  itemId: number;

  /**
   * Identifies the product matches for this tenant.
   */
  static get tableName() {
    return 'sales_channel_products';
  }

  /**
   * Scope external identifiers to the connection that supplied them.
   */
  static get idColumn() {
    return ['channelId', 'productId'];
  }
}
