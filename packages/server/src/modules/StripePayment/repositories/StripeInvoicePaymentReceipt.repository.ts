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
  /** Finds collections already applied by invoice webhooks or older Stripe imports. */
  async findInvoicePayments(
    db: Knex,
    orders: ReadonlyArray<{ orderId: string; transactionId: string }>,
  ): Promise<Set<string>> {
    const used = new Set<string>();
    if (!orders.length) return used;
    const sessions: string[] = [];
    const intents: string[] = [];
    for (const order of orders) {
      sessions.push(order.orderId);
      if (order.transactionId) intents.push(order.transactionId);
    }
    const receipts = await db(tableName)
      .whereIn('stripeCheckoutSessionId', sessions)
      .orWhereIn('stripePaymentIntentId', intents)
      .select(
        'stripeEventId',
        'stripeCheckoutSessionId',
        'stripePaymentIntentId',
      );
    for (const row of receipts) {
      // The channel register already displays its own linked payments.
      if (row.stripeEventId.startsWith('sales-channel:')) continue;
      used.add(row.stripeCheckoutSessionId);
      if (row.stripePaymentIntentId) used.add(row.stripePaymentIntentId);
    }
    const payments = await db('payment_receives')
      .whereIn('stripePintentId', intents)
      .select('stripePintentId');
    for (const row of payments) used.add(row.stripePintentId);
    return used;
  }

  /** Claims a Checkout session and its PaymentIntent across both collection paths. */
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

  /** Associates the committed native payment with the Stripe receipt. */
  async linkPayment(
    stripeEventId: string,
    paymentReceiveId: number,
    trx: Knex.Transaction,
  ): Promise<void> {
    await trx(tableName).where({ stripeEventId }).update({ paymentReceiveId });
  }
}
