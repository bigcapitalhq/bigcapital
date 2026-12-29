import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { IApplyCreditToInvoicesDeletedPayload } from '../types/CreditNoteApplyInvoice.types';
import { CreditNoteAppliedInvoice } from '../models/CreditNoteAppliedInvoice';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { events } from '@/common/events/events';
import { ServiceError } from '@/modules/Items/ServiceError';
import { CreditNote } from '../../CreditNotes/models/CreditNote';
import { ERRORS } from '../../CreditNotes/constants';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class DeleteCreditNoteApplyToInvoices {
  /**
   * @param {UnitOfWork} uow - Unit of work.
   * @param {EventEmitter2} eventPublisher - Event emitter.
   * @param {typeof CreditNoteAppliedInvoice} creditNoteAppliedInvoiceModel - Credit note applied invoice model.
   * @param {typeof CreditNote} creditNoteModel - Credit note model.
   */
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventPublisher: EventEmitter2,

    @Inject(CreditNoteAppliedInvoice.name)
    private readonly creditNoteAppliedInvoiceModel: TenantModelProxy<
      typeof CreditNoteAppliedInvoice
    >,

    @Inject(CreditNote.name)
    private readonly creditNoteModel: TenantModelProxy<typeof CreditNote>,
  ) {}

  /**
   * Removes an invoice credit application and reverses both balances.
   * @param {number} applyCreditToInvoicesId - The application to remove.
   */
  public deleteApplyCreditNoteToInvoices = async (
    applyCreditToInvoicesId: number,
  ): Promise<void> => {
    // Lock the application so only one deletion can reverse its balances.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const creditNoteAppliedToInvoice =
        await this.creditNoteAppliedInvoiceModel()
          .query(trx)
          .findById(applyCreditToInvoicesId)
          .forUpdate();

      if (!creditNoteAppliedToInvoice) {
        throw new ServiceError(ERRORS.CREDIT_NOTE_APPLY_TO_INVOICES_NOT_FOUND);
      }
      // Retrieve the credit note or throw not found service error.
      const creditNote = await this.creditNoteModel()
        .query(trx)
        .findById(creditNoteAppliedToInvoice.creditNoteId)
        .throwIfNotFound();

      // Delete credit note applied to invoices.
      await this.creditNoteAppliedInvoiceModel()
        .query(trx)
        .findById(applyCreditToInvoicesId)
        .delete();

      // Triggers `onCreditNoteApplyToInvoiceDeleted` event.
      await this.eventPublisher.emitAsync(
        events.creditNote.onApplyToInvoicesDeleted,
        {
          creditNote,
          creditNoteAppliedToInvoice,
          trx,
        } as IApplyCreditToInvoicesDeletedPayload,
      );
    });
  };
}
