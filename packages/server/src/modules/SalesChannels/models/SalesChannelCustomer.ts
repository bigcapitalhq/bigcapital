import { BaseModel } from '@/models/Model';

/** Links a registered buyer from one store to a customer in this tenant. */
export class SalesChannelCustomer extends BaseModel {
  channelId: number;
  externalId: string;
  customerId: number;

  /**
   * Identifies the tenant's store customer links.
   */
  static get tableName() {
    return 'sales_channel_customers';
  }

  /**
   * Scope the provider's customer ID to its connection.
   */
  static get idColumn() {
    return ['channelId', 'externalId'];
  }
}
