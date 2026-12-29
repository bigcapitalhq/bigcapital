import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Knex } from 'knex';
import { IRefundVendorCreditDeletingPayload } from '../types/VendorCreditRefund.types';
import { RefundVendorCredit } from '../models/RefundVendorCredit';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class DeleteRefundVendorCreditService {
  /**
   * Provides the tenant refund and the ledger that protects its postings.
   */
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventPublisher: EventEmitter2,
    private readonly ledgerStorage: LedgerStorageService,

    @Inject(RefundVendorCredit.name)
    private readonly refundVendorCreditModel: TenantModelProxy<
      typeof RefundVendorCredit
    >,
  ) {}

  /**
   * Validates the locked refund before changing the vendor credit or its postings.
   */
  public async deleteRefundVendorCreditRefund(
    refundCreditId: number,
  ): Promise<void> {
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const oldRefundCredit = await this.refundVendorCreditModel()
        .query(trx)
        .findById(refundCreditId)
        .forUpdate()
        .throwIfNotFound();

      await this.ledgerStorage.validateReferenceNotReconciled(
        refundCreditId,
        'RefundVendorCredit',
        trx,
      );

      const eventPayload: IRefundVendorCreditDeletingPayload = {
        trx,
        refundCreditId,
        oldRefundCredit,
      };
      await this.eventPublisher.emitAsync(
        events.vendorCredit.onRefundDelete,
        eventPayload,
      );
      await this.eventPublisher.emitAsync(
        events.vendorCredit.onRefundDeleting,
        eventPayload,
      );

      await this.refundVendorCreditModel()
        .query(trx)
        .findById(refundCreditId)
        .delete();

      await this.eventPublisher.emitAsync(
        events.vendorCredit.onRefundDeleted,
        eventPayload,
      );
    });
  }
}
