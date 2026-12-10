import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';

export interface StripeInvoicePaymentIdentity {
  stripeEventId: string;
  stripeCheckoutSessionId: string;
  stripePaymentIntentId: string | null;
}

const tableName = 'stripe_invoice_payment_receipts';

@Injectable()
export class StripeInvoicePaymentReceiptRepository {
  async claim(
    identity: StripeInvoicePaymentIdentity,
    trx: Knex.Transaction,
  ): Promise<boolean> {
    try {
      // The unique keys make concurrent deliveries wait for the first write.
      await trx(tableName).insert(identity);
      return true;
    } catch (error: unknown) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'ER_DUP_ENTRY'
      ) {
        return false;
      }
      throw error;
    }
  }

  async linkPayment(
    stripeEventId: string,
    paymentReceiveId: number,
    trx: Knex.Transaction,
  ): Promise<void> {
    await trx(tableName).where({ stripeEventId }).update({ paymentReceiveId });
  }
}
