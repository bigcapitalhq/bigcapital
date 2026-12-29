import { Inject, Injectable } from '@nestjs/common';
import {
  ICreditNoteEditedPayload,
  ICreditNoteEditingPayload,
} from '../types/CreditNotes.types';
import { Knex } from 'knex';
import { CreditNote } from '../models/CreditNote';
import { Contact } from '../../Contacts/models/Contact';
import { ItemsEntriesService } from '../../Items/ItemsEntries.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UnitOfWork } from '../../Tenancy/TenancyDB/UnitOfWork.service';
import { events } from '@/common/events/events';
import { CommandCreditNoteDTOTransform } from './CommandCreditNoteDTOTransform.service';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { EditCreditNoteDto } from '../dtos/CreditNote.dto';

@Injectable()
export class EditCreditNoteService {
  /**
   * @param {typeof CreditNote} creditNoteModel - The credit note model.
   * @param {typeof Contact} contactModel - The contact model.
   * @param {CommandCreditNoteDTOTransform} commandCreditNoteDTOTransform - The command credit note DTO transform service.
   * @param {ItemsEntriesService} itemsEntriesService - The items entries service.
   * @param {EventEmitter2} eventPublisher - The event publisher.
   * @param {UnitOfWork} uow - The unit of work.
   */
  constructor(
    @Inject(CreditNote.name)
    private creditNoteModel: TenantModelProxy<typeof CreditNote>,

    @Inject(Contact.name)
    private contactModel: TenantModelProxy<typeof Contact>,

    private commandCreditNoteDTOTransform: CommandCreditNoteDTOTransform,
    private itemsEntriesService: ItemsEntriesService,
    private eventPublisher: EventEmitter2,
    private uow: UnitOfWork,
  ) {}

  /**
   * Edits the given credit note.
   * @param {ICreditNoteEditDTO} creditNoteEditDTO -
   */
  public async editCreditNote(
    creditNoteId: number,
    creditNoteEditDTO: EditCreditNoteDto,
  ) {
    // Sales the credit note transactions with associated entries.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Validates the edit operation against the locked credit note row.
      const { oldCreditNote, creditNoteModel } = await this.validate(
        creditNoteId,
        creditNoteEditDTO,
        trx,
      );
      // Triggers `onCreditNoteEditing` event.
      await this.eventPublisher.emitAsync(events.creditNote.onEditing, {
        creditNoteEditDTO,
        oldCreditNote,
        trx,
      } as ICreditNoteEditingPayload);

      // Fetch the saved graph so subscribers see the original opening date on published notes.
      const creditNote = await this.creditNoteModel()
        .query(trx)
        .upsertGraphAndFetch({
          id: creditNoteId,
          ...creditNoteModel,
        });
      // Triggers `onCreditNoteEdited` event.
      await this.eventPublisher.emitAsync(events.creditNote.onEdited, {
        trx,
        oldCreditNote,
        creditNoteId,
        creditNote,
        creditNoteEditDTO,
      } as ICreditNoteEditedPayload);

      return creditNote;
    });
  }

  /**
   * Validates the edit credit note operation against the locked credit note
   * row: existence, customer, items entries and the new amount against the
   * already used amounts.
   * @param {number} creditNoteId - Credit note id.
   * @param {EditCreditNoteDto} creditNoteEditDTO - Credit note edit DTO.
   * @param {Knex.Transaction} trx - Locks the credit note row (FOR UPDATE).
   * @returns {Promise<{ oldCreditNote: CreditNote, creditNoteModel: CreditNote }>}
   */
  async validate(
    creditNoteId: number,
    creditNoteEditDTO: EditCreditNoteDto,
    trx: Knex.Transaction,
  ): Promise<{ oldCreditNote: CreditNote; creditNoteModel: CreditNote }> {
    // Retrieve the credit note with a row lock or throw not found service error.
    const oldCreditNote = await this.creditNoteModel()
      .query(trx)
      .findById(creditNoteId)
      .forUpdate()
      .throwIfNotFound();

    // Validate customer existance.
    const customer = await this.contactModel()
      .query(trx)
      .findById(creditNoteEditDTO.customerId)
      .throwIfNotFound();

    // Validate items ids existance.
    await this.itemsEntriesService.validateItemsIdsExistance(
      creditNoteEditDTO.entries,
    );
    // Validate non-sellable entries items.
    await this.itemsEntriesService.validateNonSellableEntriesItems(
      creditNoteEditDTO.entries,
    );
    // Validate entries have an item or a description with a sell account.
    await this.itemsEntriesService.validateEntriesItemOrAccount(
      creditNoteEditDTO.entries,
      'sellAccountId',
    );
    // Validate the items entries existance.
    await this.itemsEntriesService.validateEntriesIdsExistance(
      creditNoteId,
      'CreditNote',
      creditNoteEditDTO.entries,
    );
    // Transformes the given DTO to storage layer data.
    const creditNoteModel =
      await this.commandCreditNoteDTOTransform.transformCreateEditDTOToModel(
        creditNoteEditDTO,
        customer.currencyCode,
        oldCreditNote,
        trx,
      );
    /*
     * Validate the new amount is not smaller than the already refunded
     * and applied-to-invoices amounts against the locked row.
     */
    this.commandCreditNoteDTOTransform.validateCreditAmountNotBelowUsed(
      oldCreditNote,
      creditNoteModel.amount,
    );
    return { oldCreditNote, creditNoteModel };
  }
}
