import type { Knex } from 'knex';
import { GetSaleInvoice } from '../SaleInvoices/queries/GetSaleInvoice.service';
import { CreatePaymentReceivedService } from '../PaymentReceived/commands/CreatePaymentReceived.serivce';
import { UnitOfWork } from '../Tenancy/TenancyDB/UnitOfWork.service';
import { Injectable } from '@nestjs/common';
import { AccountRepository } from '../Accounts/repositories/Account.repository';
import { StripeInvoicePaymentReceiptRepository } from './repositories/StripeInvoicePaymentReceipt.repository';
import type { StripeInvoicePaymentIdentity } from './repositories/StripeInvoicePaymentReceipt.repository';

interface StripeInvoicePayment extends StripeInvoicePaymentIdentity {
  saleInvoiceId: number;
  paidAmount: number;
}

@Injectable()
export class CreatePaymentReceiveStripePayment {
  constructor(
    private readonly getSaleInvoiceService: GetSaleInvoice,
    private readonly createPaymentReceivedService: CreatePaymentReceivedService,
    private readonly uow: UnitOfWork,
    private readonly accountRepository: AccountRepository,
    private readonly paymentReceipts: StripeInvoicePaymentReceiptRepository,
  ) {}

  /**
   * Creates a payment received transaction associated to the given invoice.
   */
  async createPaymentReceived({
    saleInvoiceId,
    paidAmount,
    ...identity
  }: StripeInvoicePayment): Promise<void> {
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      if (!(await this.paymentReceipts.claim(identity, trx))) {
        return;
      }

      // Finds or creates a new stripe payment clearing account (current asset).
      const stripeClearingAccount =
        await this.accountRepository.findOrCreateStripeClearing({}, trx);

      // Retrieves the given invoice to create payment transaction associated to it.
      const invoice = await this.getSaleInvoiceService.getSaleInvoice(
        saleInvoiceId,
        trx,
      );

      const paymentReceivedDTO = {
        customerId: invoice.customerId,
        paymentDate: new Date(),
        amount: paidAmount,
        exchangeRate: 1,
        referenceNo: '',
        statement: '',
        depositAccountId: stripeClearingAccount.id,
        branchId: invoice.branchId,
        entries: [{ invoiceId: saleInvoiceId, paymentAmount: paidAmount }],
      };
      // Create a payment received transaction associated to the given invoice.
      const payment =
        await this.createPaymentReceivedService.createPaymentReceived(
          paymentReceivedDTO,
          trx,
        );
      await this.paymentReceipts.linkPayment(
        identity.stripeEventId,
        payment.id,
        trx,
      );
    });
  }
}
