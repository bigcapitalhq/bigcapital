import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Knex } from 'knex';
import { IRefundCreditNoteDeletingPayload } from '../types/CreditNoteRefunds.types';
import { RefundCreditNote } from '../models/RefundCreditNote';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class DeleteRefundCreditNoteService {
  /** Provides the tenant refund and the ledger that protects its postings. */
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventPublisher: EventEmitter2,
    private readonly ledgerStorage: LedgerStorageService,

    @Inject(RefundCreditNote.name)
    private readonly refundCreditNoteModel: TenantModelProxy<
      typeof RefundCreditNote
    >,
  ) {}

  /** Validates the locked refund before changing the credit note or its postings. */
  public deleteCreditNoteRefund = async (refundCreditId: number) => {
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const oldRefundCredit = await this.refundCreditNoteModel()
        .query(trx)
        .findById(refundCreditId)
        .forUpdate()
        .throwIfNotFound();

      await this.ledgerStorage.validateReferenceNotReconciled(
        refundCreditId,
        'RefundCreditNote',
        trx,
      );

      const eventPayload: IRefundCreditNoteDeletingPayload = {
        trx,
        refundCreditId,
        oldRefundCredit,
      };
      await this.eventPublisher.emitAsync(
        events.creditNote.onRefundDelete,
        eventPayload,
      );
      await this.eventPublisher.emitAsync(
        events.creditNote.onRefundDeleting,
        eventPayload,
      );

      await this.refundCreditNoteModel()
        .query(trx)
        .findById(refundCreditId)
        .delete();

      await this.eventPublisher.emitAsync(
        events.creditNote.onRefundDeleted,
        eventPayload,
      );
    });
  };
}
