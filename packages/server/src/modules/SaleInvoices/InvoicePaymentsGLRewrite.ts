import { Knex } from 'knex';
import * as async from 'async';
import { Inject, Injectable } from '@nestjs/common';
import { PaymentReceivedGLEntries } from '../PaymentReceived/commands/PaymentReceivedGLEntries';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { PaymentReceivedEntry } from '../PaymentReceived/models/PaymentReceivedEntry';

@Injectable()
export class InvoicePaymentsGLEntriesRewrite {
  constructor(
    private readonly paymentGLEntries: PaymentReceivedGLEntries,

    @Inject(PaymentReceivedEntry.name)
    private readonly paymentReceivedEntryModel: TenantModelProxy<
      typeof PaymentReceivedEntry
    >,
  ) {}

  /**
   * Rewrites the payment GL entries task.
   * @param   {{ tenantId: number, paymentId: number, trx: Knex?.Transaction }}
   * @returns {Promise<void>}
   */
  public rewritePaymentsGLEntriesTask = async ({ paymentId, trx }) => {
    await this.paymentGLEntries.rewritePaymentGLEntries(paymentId, trx);
  };

  /**
   * Rewrites the payment GL entries of the given payments ids.
   * @param {number[]} paymentsIds
   * @param {Knex.Transaction} trx
   */
  public rewritePaymentsGLEntriesQueue = async (
    paymentsIds: number[],
    trx?: Knex.Transaction,
  ) => {
    // Initiate a new queue for rewriting the payments GL entries.
    const rewritePaymentGL = async.queue(this.rewritePaymentsGLEntriesTask, 10);
    const errors: Error[] = [];

    // Drop the pending payments once a rewrite fails.
    rewritePaymentGL.error((error: Error) => {
      errors.push(error);
      rewritePaymentGL.remove(() => true);
    });
    paymentsIds.forEach((paymentId: number) => {
      rewritePaymentGL.push({ paymentId, trx });
    });
    if (paymentsIds.length > 0) {
      await rewritePaymentGL.drain();
    }
    // Throw after the running rewrites settle, since they share
    // the transaction that the caller rolls back.
    if (errors.length > 0) {
      throw errors[0];
    }
  };

  /**
   * Rewrites the payments GL entries that associated to the given invoice.
   * @param {number} invoiceId
   * @param {Knex.Transaction} trx
   * @ {Promise<void>}
   */
  public invoicePaymentsGLEntriesRewrite = async (
    invoiceId: number,
    trx?: Knex.Transaction,
  ) => {
    const invoicePaymentEntries = await this.paymentReceivedEntryModel()
      .query()
      .where('invoiceId', invoiceId);

    const paymentsIds = invoicePaymentEntries.map((e) => e.paymentReceiveId);

    await this.rewritePaymentsGLEntriesQueue(paymentsIds, trx);
  };
}
