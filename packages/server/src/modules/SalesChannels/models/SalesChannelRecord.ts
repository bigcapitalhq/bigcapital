import { fn, Model, ref } from 'objection';
import { BaseModel } from '@/models/Model';
import { PaymentReceived } from '@/modules/PaymentReceived/models/PaymentReceived';
import { PaymentReceivedEntry } from '@/modules/PaymentReceived/models/PaymentReceivedEntry';
import { SaleInvoice } from '@/modules/SaleInvoices/models/SaleInvoice';
import { SalesChannel } from './SalesChannel';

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
  postedDocumentHash: string | null;
  decisionVersion: number;
  actionBy: number | null;
  actionAt: Date | null;

  invoice?: SaleInvoice | null;
  payment?: PaymentReceived | null;
  allocation?: PaymentReceivedEntry | null;

  /**
   * Identifies the tenant's order register table.
   */
  static get tableName() {
    return 'sales_channel_records';
  }

  /**
   * Links a store order to the exact documents and allocation created during approval.
   */
  static get relationMappings() {
    return {
      channel: {
        relation: Model.BelongsToOneRelation,
        modelClass: SalesChannel,
        join: {
          from: `${this.tableName}.channelId`,
          to: `${SalesChannel.tableName}.id`,
        },
      },
      invoice: {
        relation: Model.BelongsToOneRelation,
        modelClass: SaleInvoice,
        join: {
          from: `${this.tableName}.invoiceId`,
          to: `${SaleInvoice.tableName}.id`,
        },
      },
      payment: {
        relation: Model.BelongsToOneRelation,
        modelClass: PaymentReceived,
        join: {
          from: `${this.tableName}.paymentId`,
          to: `${PaymentReceived.tableName}.id`,
        },
      },
      // Verify the exact allocation between the two linked documents.
      allocation: {
        relation: Model.BelongsToOneRelation,
        modelClass: PaymentReceivedEntry,
        join: {
          from: [`${this.tableName}.paymentId`, `${this.tableName}.invoiceId`],
          to: [
            `${PaymentReceivedEntry.tableName}.paymentReceiveId`,
            `${PaymentReceivedEntry.tableName}.invoiceId`,
          ],
        },
      },
    };
  }

  /**
   * Keeps provider payment references case-sensitive under the tenant's database collation.
   */
  static transactionIdExpression() {
    const id = fn('JSON_EXTRACT', ref('snapshot'), '$.transactionId');
    return fn('BINARY', fn('JSON_UNQUOTE', id));
  }
}
