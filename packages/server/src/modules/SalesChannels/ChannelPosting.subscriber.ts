import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { events } from '@/common/events/events';
import type { IPaymentReceivedDeletedPayload } from '../PaymentReceived/types/PaymentReceived.types';
import type { ISaleInvoiceDeletedPayload } from '../SaleInvoices/SaleInvoice.types';
import { isMissingChannelSchema } from './utils/isMissingChannelSchema';
import { SalesChannelRecord } from './models/SalesChannelRecord';

@Injectable()
export class ChannelPostingSubscriber {
  /**
   * Resolves the order register for the tenant that deleted the document.
   */
  constructor(
    @Inject(SalesChannelRecord.name)
    private readonly salesChannelRecordModel: TenantModelProxy<
      typeof SalesChannelRecord
    >,
  ) {}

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
      await this.salesChannelRecordModel()
        .query(trx)
        .where(column, id)
        .patch({ [column]: null });
    } catch (error) {
      // Tenants awaiting the sales channels migration have no order links.
      if (!isMissingChannelSchema(error)) throw error;
    }
  }
}
