import { Knex } from 'knex';
import { omit, sumBy } from 'lodash';
import * as moment from 'moment';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { Inject, Injectable } from '@nestjs/common';
import {
  IManualJournalEventEditedPayload,
  IManualJournalEditingPayload,
} from '../types/ManualJournals.types';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { CommandManualJournalValidators } from './CommandManualJournalValidators.service';
import { events } from '@/common/events/events';
import { ManualJournal } from '../models/ManualJournal';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { EditManualJournalDto } from '../dtos/ManualJournal.dto';
import { CommandTrackingCategoryValidator } from '@/modules/TrackingCategories/commands/CommandTrackingCategoryValidator.service';
import { getAssignedTrackingCategoryIds } from '@/modules/TrackingCategories/utils';
import { retainReconciledJournalEntries } from './retainReconciledJournalEntries';

@Injectable()
export class EditManualJournal {
  /**
   * Provides the journal, its posting locks and the validators used during edits.
   */
  constructor(
    private eventPublisher: EventEmitter2,
    private uow: UnitOfWork,
    private readonly ledgerStorage: LedgerStorageService,
    private validator: CommandManualJournalValidators,
    private trackingCategoriesValidator: CommandTrackingCategoryValidator,

    @Inject(ManualJournal.name)
    private manualJournalModel: TenantModelProxy<typeof ManualJournal>,
  ) {}

  /**
   * Authorize the manual journal editing.
   * @param {number} manualJournalId - Manual journal id.
   * @param {IManualJournalDTO} manualJournalDTO - Manual journal DTO.
   */
  private authorize = async (
    manualJournalId: number,
    manualJournalDTO: EditManualJournalDto,
    previousAssignments: string[],
    previousCategoryIds: number[],
    trx: Knex.Transaction,
  ) => {
    // Validates the total credit and debit to be equals.
    this.validator.valdiateCreditDebitTotalEquals(manualJournalDTO);

    // Validate the contacts existance.
    await this.validator.validateContactsExistance(manualJournalDTO);

    // Validates entries accounts existance.
    await this.validator.validateAccountsExistance(manualJournalDTO);
    await this.validator.validateEntryDimensions(manualJournalDTO.entries);

    // Validates the manual journal number uniquiness.
    if (manualJournalDTO.journalNumber) {
      await this.validator.validateManualJournalNoUnique(
        manualJournalDTO.journalNumber,
        manualJournalId,
        trx,
      );
    }
    // Validate accounts with contact type from the given config.
    await this.validator.dynamicValidateAccountsWithContactType(
      manualJournalDTO.entries,
    );
    /*
     * Validates the tracking category assignments. Archived assignments are
     * allowed only when they already existed on the journal.
     */
    await this.trackingCategoriesValidator.validateEntries(
      manualJournalDTO.entries,
      { allowInactive: true, previousAssignments, previousCategoryIds },
    );
  };

  /**
   * Validates cleared lines before updating the journal and its remaining postings atomically.
   */
  public async editJournalEntries(
    manualJournalId: number,
    manualJournalDTO: EditManualJournalDto,
  ): Promise<{
    manualJournal: ManualJournal;
    oldManualJournal: ManualJournal;
  }> {
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const oldManualJournal = await this.manualJournalModel()
        .query(trx)
        .findById(manualJournalId)
        .forUpdate()
        .withGraphFetched('entries.trackingCategories')
        .throwIfNotFound();

      const links = await this.ledgerStorage.getReconciledReferenceEntries(
        manualJournalId,
        'Journal',
        trx,
      );
      const { entries, retained } = retainReconciledJournalEntries(
        oldManualJournal,
        manualJournalDTO,
        links,
      );

      // Allow previously assigned dimensions to survive edits after archival.
      const previousAssignments = (oldManualJournal.entries ?? []).flatMap(
        (entry) =>
          (entry.trackingCategories ?? []).map(
            (assignment) => `${assignment.categoryId}:${assignment.optionId}`,
          ),
      );
      const previousCategoryIds = getAssignedTrackingCategoryIds(
        oldManualJournal.entries ?? [],
      );

      // Authorize manual journal editing.
      await this.authorize(
        manualJournalId,
        manualJournalDTO,
        previousAssignments,
        previousCategoryIds,
        trx,
      );

      // Triggers `onManualJournalEditing` event.
      await this.eventPublisher.emitAsync(events.manualJournals.onEditing, {
        manualJournalDTO,
        oldManualJournal,
        trx,
      } as IManualJournalEditingPayload);

      // Retained entries are represented by their original source IDs.
      await this.manualJournalModel()
        .query(trx)
        .upsertGraph({
          id: manualJournalId,
          ...omit(manualJournalDTO, ['publish', 'attachments', 'entries']),
          ...(manualJournalDTO.publish && !oldManualJournal.publishedAt
            ? { publishedAt: moment().toMySqlDateTime() }
            : {}),
          amount: sumBy(manualJournalDTO.entries, 'credit') || 0,
          date: moment(manualJournalDTO.date).toDate(),
          entries,
        });
      // Retrieve the given manual journal with associated entries after modifications.
      const manualJournal = await this.manualJournalModel()
        .query(trx)
        .findById(manualJournalId)
        .withGraphFetched('entries');

      // Triggers `onManualJournalEdited` event.
      await this.eventPublisher.emitAsync(events.manualJournals.onEdited, {
        manualJournal,
        retained,
        oldManualJournal,
        manualJournalDTO,
        trx,
      } as IManualJournalEventEditedPayload);

      return { manualJournal, oldManualJournal };
    });
  }
}
