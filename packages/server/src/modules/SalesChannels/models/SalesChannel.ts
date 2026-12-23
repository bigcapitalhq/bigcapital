import { BaseModel } from '@/models/Model';

export type SalesChannelProvider = 'woocommerce' | 'shopify' | 'stripe';

/** Stores one provider connection and its reviewed accounting settings in a tenant. */
export class SalesChannel extends BaseModel {
  provider: SalesChannelProvider;
  name: string;
  storeUrl: string;
  externalShopId: string | null;
  status: 'connected' | 'paused' | 'disconnected';
  credentials: string | null;
  mappings: string | null;
  version: number;
  lastSyncAt: Date | null;
  previewId: string | null;

  /** Identifies the tenant's channel configuration table. */
  static get tableName() {
    return 'sales_channels';
  }
}
