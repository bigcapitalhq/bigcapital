import { BaseModel } from '@/models/Model';

/** Keeps an order's review decision and native posting links across preview runs. */
export class SalesChannelRecord extends BaseModel {
  channelId: number;
  orderId: string;
  previewId: string;
  snapshot: string;
  excluded: boolean;
  invoiceId: number | null;
  paymentId: number | null;
  paymentClaim: string | null;
  postedHash: string | null;
  actionBy: number | null;
  actionAt: Date | null;

  /** Identifies the tenant's order register table. */
  static get tableName() {
    return 'sales_channel_records';
  }
}
