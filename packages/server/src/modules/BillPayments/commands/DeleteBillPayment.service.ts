import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import {
  IBillPaymentDeletingPayload,
  IBillPaymentEventDeletedPayload,
} from '../types/BillPayments.types';
import { BillPayment } from '../models/BillPayment';
import { BillPaymentEntry } from '../models/BillPaymentEntry';
import { BillPaymentValidators } from './BillPaymentValidators.service';
import { UnitOfWork } from '../../Tenancy/TenancyDB/UnitOfWork.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class DeleteBillPayment {
  /**
   * Provides the payment models, transaction and validation services.
   */
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly validators: BillPaymentValidators,

    @Inject(BillPayment.name)
    private readonly billPaymentModel: TenantModelProxy<typeof BillPayment>,

    @Inject(BillPaymentEntry.name)
    private readonly billPaymentEntryModel: TenantModelProxy<
      typeof BillPaymentEntry
    >,
  ) {}

  /**
   * Deletes the bill payment and associated transactions.
   * @param {Integer} billPaymentId - The given bill payment id.
   * @param {Knex.Transaction} trx - Database transaction instance.
   * @return {Promise}
   */
  public async deleteBillPayment(
    billPaymentId: number,
    trx?: Knex.Transaction,
  ) {
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const oldBillPayment = await this.billPaymentModel()
        .query(trx)
        .withGraphFetched('entries')
        .findById(billPaymentId)
        .forUpdate()
        .throwIfNotFound();

      await this.validators.validatePaymentNotReconciled(billPaymentId, trx);

      // Triggers `onBillPaymentDeleting` payload.
      await this.eventEmitter.emitAsync(events.billPayment.onDeleting, {
        oldBillPayment,
        trx,
      } as IBillPaymentDeletingPayload);

      // Deletes the bill payment associated entries.
      await this.billPaymentEntryModel()
        .query(trx)
        .where('bill_payment_id', billPaymentId)
        .delete();

      // Deletes the bill payment transaction.
      await this.billPaymentModel()
        .query(trx)
        .where('id', billPaymentId)
        .delete();

      // Triggers `onBillPaymentDeleted` event.
      await this.eventEmitter.emitAsync(events.billPayment.onDeleted, {
        billPaymentId,
        oldBillPayment,
        trx,
      } as IBillPaymentEventDeletedPayload);
    }, trx);
  }
}
