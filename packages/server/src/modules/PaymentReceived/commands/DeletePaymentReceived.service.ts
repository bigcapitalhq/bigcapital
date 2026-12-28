import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { events } from '@/common/events/events';
import { PaymentReceived } from '../models/PaymentReceived';
import { PaymentReceivedEntry } from '../models/PaymentReceivedEntry';
import { PaymentReceivedValidators } from './PaymentReceivedValidators.service';
import {
  IPaymentReceivedDeletingPayload,
  IPaymentReceivedDeletedPayload,
} from '../types/PaymentReceived.types';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class DeletePaymentReceivedService {
  /**
   * Provides the payment models, transaction and validation services.
   */
  constructor(
    private eventPublisher: EventEmitter2,
    private uow: UnitOfWork,
    private readonly validators: PaymentReceivedValidators,

    @Inject(PaymentReceived.name)
    private paymentReceiveModel: TenantModelProxy<typeof PaymentReceived>,

    @Inject(PaymentReceivedEntry.name)
    private paymentReceiveEntryModel: TenantModelProxy<
      typeof PaymentReceivedEntry
    >,
  ) {}

  /**
   * Deletes the given payment receive with associated entries
   * and journal transactions.
   * -----
   * - Deletes the payment receive transaction.
   * - Deletes the payment receive associated entries.
   * - Deletes the payment receive associated journal transactions.
   * - Revert the customer balance.
   * - Revert the payment amount of the associated invoices.
   * @async
   * @param {Integer} paymentReceiveId - Payment receive id.
   * @param {Knex.Transaction} trx - Database transaction instance.
   */
  public async deletePaymentReceive(
    paymentReceiveId: number,
    trx?: Knex.Transaction,
  ) {
    // Delete payment receive transaction and associate transactions under UOW env.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Lock the payment row so a concurrent delete waits and then fails as not found.
      const oldPaymentReceive = await this.paymentReceiveModel()
        .query(trx)
        .withGraphFetched('entries')
        .findById(paymentReceiveId)
        .forUpdate()
        .throwIfNotFound();

      await this.validators.validatePaymentNotReconciled(
        oldPaymentReceive,
        trx,
      );

      // Triggers `onPaymentReceiveDeleting` event.
      await this.eventPublisher.emitAsync(events.paymentReceive.onDeleting, {
        oldPaymentReceive,
        trx,
      } as IPaymentReceivedDeletingPayload);

      // Deletes the payment receive associated entries.
      await this.paymentReceiveEntryModel()
        .query(trx)
        .where('payment_receive_id', paymentReceiveId)
        .delete();

      // Deletes the payment receive transaction.
      await this.paymentReceiveModel()
        .query(trx)
        .findById(paymentReceiveId)
        .delete();

      // Triggers `onPaymentReceiveDeleted` event.
      await this.eventPublisher.emitAsync(events.paymentReceive.onDeleted, {
        paymentReceiveId,
        oldPaymentReceive,
        trx,
      } as IPaymentReceivedDeletedPayload);
    }, trx);
  }
}
