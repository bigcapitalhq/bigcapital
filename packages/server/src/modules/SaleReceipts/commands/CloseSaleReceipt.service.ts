import { Inject, Injectable } from '@nestjs/common';
import * as moment from 'moment';
import { Knex } from 'knex';
import {
  ISaleReceiptEventClosedPayload,
  ISaleReceiptEventClosingPayload,
} from '../types/SaleReceipts.types';
import { SaleReceiptValidators } from './SaleReceiptValidators.service';
import { SaleReceipt } from '../models/SaleReceipt';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class CloseSaleReceipt {
  /**
   * @param {EventEmitter2} eventEmitter - Event emitter.
   * @param {UnitOfWork} uow - Unit of work.
   * @param {SaleReceiptValidators} validators - Sale receipt validators.
   * @param {TenantModelProxy<typeof SaleReceipt>} saleReceiptModel - Sale receipt model.
   */
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly validators: SaleReceiptValidators,

    @Inject(SaleReceipt.name)
    private readonly saleReceiptModel: TenantModelProxy<typeof SaleReceipt>,
  ) {}

  /**
   * Closes the locked receipt only if it is still a draft without reconciled postings.
   */
  public async closeSaleReceipt(saleReceiptId: number): Promise<void> {
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const oldSaleReceipt = await this.saleReceiptModel()
        .query(trx)
        .findById(saleReceiptId)
        .forUpdate()
        .withGraphFetched('entries.batches')
        .throwIfNotFound();

      this.validators.validateReceiptNotClosed(oldSaleReceipt);
      await this.validators.validateReceiptNotReconciled(saleReceiptId, trx);

      // Triggers `onSaleReceiptClosing` event.
      await this.eventEmitter.emitAsync(events.saleReceipt.onClosing, {
        oldSaleReceipt,
        trx,
      } as ISaleReceiptEventClosingPayload);

      // Mark the sale receipt as closed on the storage.
      const saleReceipt = await this.saleReceiptModel()
        .query(trx)
        .patchAndFetchById(saleReceiptId, {
          closedAt: moment().toMySqlDateTime(),
        })
        .withGraphFetched('entries.batches');

      // Triggers `onSaleReceiptClosed` event.
      await this.eventEmitter.emitAsync(events.saleReceipt.onClosed, {
        saleReceiptId,
        saleReceipt,
        trx,
      } as ISaleReceiptEventClosedPayload);
    });
  }
}
