import { snakeCase } from 'lodash';
import { DBError } from 'objection';
import { BaseModel } from '@/models/Model';

export type SalesChannelProvider = 'woocommerce';

/**
 * Recognizes missing channel tables or a specified pending column without hiding other query failures.
 */
export function isMissingChannelSchema(
  error: unknown,
  column?: keyof SalesChannel,
): boolean {
  const cause = error instanceof DBError ? error.nativeError : error;
  if (!cause || typeof cause !== 'object' || !('code' in cause)) return false;
  if (cause.code === 'ER_NO_SUCH_TABLE') return true;
  if (cause.code !== 'ER_BAD_FIELD_ERROR' || !column) return false;

  // The driver's message can include the entire query, including unrelated columns.
  const message =
    'sqlMessage' in cause
      ? cause.sqlMessage
      : 'message' in cause && cause.message;
  return (
    typeof message === 'string' &&
    message.toLowerCase().includes(snakeCase(column))
  );
}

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
