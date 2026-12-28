import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { events } from '@/common/events/events';
import type { IPaymentReceivedDeletedPayload } from '../PaymentReceived/types/PaymentReceived.types';
import type { ISaleInvoiceDeletedPayload } from '../SaleInvoices/SaleInvoice.types';
import { isMissingChannelSchema } from './models/SalesChannel';
import { SalesChannelRecord } from './models/SalesChannelRecord';

@Injectable()
export class ChannelPostingSubscriber {
  /**
   * Remove the deleted invoice link while retaining any surviving payment.
   */
  @OnEvent(events.saleInvoice.onDeleted, { suppressErrors: false })
  async unlinkInvoice({ saleInvoiceId, trx }: ISaleInvoiceDeletedPayload) {
    await this.unlink(trx, 'invoiceId', saleInvoiceId);
  }

  /**
   * Remove the deleted payment link while retaining the original invoice.
   */
  @OnEvent(events.paymentReceive.onDeleted, { suppressErrors: false })
  async unlinkPayment({
    paymentReceiveId,
    trx,
  }: IPaymentReceivedDeletedPayload) {
    await this.unlink(trx, 'paymentId', paymentReceiveId);
  }

  /**
   * Clear only the matching link in the deletion transaction, preserving import claims.
   */
  private async unlink(
    trx: Knex.Transaction,
    column: 'invoiceId' | 'paymentId',
    id: number,
  ) {
    try {
      await SalesChannelRecord.query(trx)
        .where(column, id)
        .patch({ [column]: null });
    } catch (error) {
      // Tenants awaiting the sales channels migration have no order links.
      if (!isMissingChannelSchema(error)) throw error;
    }
  }
}
