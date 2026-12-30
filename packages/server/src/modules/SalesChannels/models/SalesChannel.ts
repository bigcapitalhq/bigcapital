import { BaseModel } from '@/models/Model';
import type { SalesChannelProvider } from '../ChannelIdentifiers';

/** Stores one provider connection and its reviewed accounting settings in a tenant. */
export class SalesChannel extends BaseModel {
  provider: SalesChannelProvider;
  name: string;
  storeUrl: string;
  storeUrlHash: string;
  status: 'connected' | 'paused' | 'disconnected';
  credentials: string | null;
  mappings: string | null;
  version: number;
  lastSyncAt: Date | null;
  previewId: string | null;
  webhookRoute: string | null;
  pendingWebhook: string | null;
  transactionStartDate: string | null;
  syncCursor: number | null;
  syncRevision: number;
  stockSyncVersion: number | null;
  autoPostBy: number | null;
  productTrackingEnabled: boolean;
  productTrackingBy: number | null;
  customerTrackingEnabled: boolean;
  customerTrackingBy: number | null;

  /**
   * Identifies the tenant's channel configuration table.
   */
  static get tableName() {
    return 'sales_channels';
  }
}
