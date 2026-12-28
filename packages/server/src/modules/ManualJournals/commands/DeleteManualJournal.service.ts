import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  IManualJournalEventDeletedPayload,
  IManualJournalDeletingPayload,
} from '../types/ManualJournals.types';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { ManualJournal } from '../models/ManualJournal';
import { ManualJournalEntry } from '../models/ManualJournalEntry';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class DeleteManualJournalService {
  /**
   * Provides the journal and ledger services for atomic deletion.
   */
  constructor(
    private readonly eventPublisher: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly ledgerStorage: LedgerStorageService,

    @Inject(ManualJournal.name)
    private readonly manualJournalModel: TenantModelProxy<typeof ManualJournal>,

    @Inject(ManualJournalEntry.name)
    private readonly manualJournalEntryModel: TenantModelProxy<
      typeof ManualJournalEntry
    >,
  ) {}

  /**
   * Deletes the journal only when all of its postings are unreconciled.
   * @param {number} manualJournalId
   * @param {Knex.Transaction} trx - Database transaction instance.
   * @return {Promise<void>}
   */
  public deleteManualJournal = async (
    manualJournalId: number,
    trx?: Knex.Transaction,
  ): Promise<{
    oldManualJournal: ManualJournal;
  }> => {
    // Deletes the manual journal with associated transactions under unit-of-work envirement.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Validate the manual journal exists and lock it to serialize concurrent deletes.
      const oldManualJournal = await this.manualJournalModel()
        .query(trx)
        .findById(manualJournalId)
        .forUpdate()
        .throwIfNotFound();

      await this.ledgerStorage.validateReferenceNotReconciled(
        manualJournalId,
        'Journal',
        trx,
      );

      // Triggers `onManualJournalDeleting` event.
      await this.eventPublisher.emitAsync(events.manualJournals.onDeleting, {
        oldManualJournal,
        trx,
      } as IManualJournalDeletingPayload);

      // Deletes the manual journal entries.
      await this.manualJournalEntryModel()
        .query(trx)
        .where('manualJournalId', manualJournalId)
        .delete();

      // Deletes the manual journal transaction.
      await this.manualJournalModel()
        .query(trx)
        .findById(manualJournalId)
        .delete();

      // Triggers `onManualJournalDeleted` event.
      await this.eventPublisher.emitAsync(events.manualJournals.onDeleted, {
        manualJournalId,
        oldManualJournal,
        trx,
      } as IManualJournalEventDeletedPayload);

      return { oldManualJournal };
    }, trx);
  };
}
