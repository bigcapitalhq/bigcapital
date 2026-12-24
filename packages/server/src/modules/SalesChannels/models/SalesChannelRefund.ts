import { Model } from 'objection';
import { BaseModel } from '@/models/Model';
import { RefundCreditNote } from '@/modules/CreditNoteRefunds/models/RefundCreditNote';
import { CreditNote } from '@/modules/CreditNotes/models/CreditNote';
import type { RefundClaim } from '../ChannelRefunds';

/** Links a provider refund to its original credit and any later return of funds. */
export class SalesChannelRefund extends BaseModel implements RefundClaim {
  channelId: number;
  recordId: number;
  refundId: string;
  creditHash: string;
  creditNoteId: number;
  creditBy: number;
  refundPaymentId: number | null;
  paymentBy: number | null;
  paymentDate: string | null;

  creditNote?: CreditNote;
  refundPayment?: RefundCreditNote;

  /** Identifies the tenant's permanent refund claims. */
  static get tableName() {
    return 'sales_channel_refunds';
  }

  /** Resolve the linked documents independently so missing or changed links remain detectable. */
  static get relationMappings() {
    return {
      creditNote: {
        relation: Model.BelongsToOneRelation,
        modelClass: CreditNote,
        join: {
          from: `${this.tableName}.creditNoteId`,
          to: `${CreditNote.tableName}.id`,
        },
      },
      refundPayment: {
        relation: Model.BelongsToOneRelation,
        modelClass: RefundCreditNote,
        join: {
          from: `${this.tableName}.refundPaymentId`,
          to: `${RefundCreditNote.tableName}.id`,
        },
      },
    };
  }
}
