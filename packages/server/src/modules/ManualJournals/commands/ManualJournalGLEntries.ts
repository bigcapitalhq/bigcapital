import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { ManualJournal } from '../models/ManualJournal';
import { RetainedJournalEntry } from '../types/ManualJournals.types';
import { ManualJournalGL } from './ManualJournalGL';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class ManualJournalGLEntries {
  /**
   * @param {typeof ManualJournal} manualJournalModel - The manual journal model.
   * @param {LedgerStorageService} ledgerStorage - The ledger storage service.
   */
  constructor(
    @Inject(ManualJournal.name)
    private readonly manualJournalModel: TenantModelProxy<typeof ManualJournal>,
    private readonly ledgerStorage: LedgerStorageService,
  ) {}

  /**
   * Posts new journal lines and skips source rows that already have a retained posting.
   */
  public createManualJournalGLEntries = async (
    manualJournalId: number,
    trx?: Knex.Transaction,
    retainedEntryIds: number[] = [],
  ) => {
    // Retrieves the given manual journal with associated entries.
    const query = this.manualJournalModel()
      .query(trx)
      .findById(manualJournalId)
      .withGraphFetched('entries.account')
      .withGraphFetched('entries.trackingCategories');

    if (retainedEntryIds.length) {
      query.modifyGraph('entries', (entries) =>
        entries.whereNotIn('id', retainedEntryIds),
      );
    }
    const manualJournal = await query;
    if (!manualJournal.entries.length) return;

    // Retrieves the ledger entries of the given manual journal.
    const ledger = new ManualJournalGL(manualJournal).getManualJournalGLedger();

    // Commits the given ledger on the storage.
    await this.ledgerStorage.commit(ledger, trx);
  };

  /**
   * Replaces only uncleared lines so retained postings keep their original IDs and balances.
   */
  public async editManualJournalGLEntries(
    manualJournalId: number,
    retained: RetainedJournalEntry[],
    trx: Knex.Transaction,
  ): Promise<void> {
    await this.ledgerStorage.deleteByReference(
      manualJournalId,
      'Journal',
      trx,
      retained.map((entry) => entry.accountTransactionId),
    );
    await this.createManualJournalGLEntries(
      manualJournalId,
      trx,
      retained.map((entry) => entry.journalEntryId),
    );
  }

  /**
   * Deletes the manual journal GL entries.
   * @param {number} manualJournalId - The manual journal ID.
   * @param {Knex.Transaction} trx - The knex transaction.
   */
  public revertManualJournalGLEntries = async (
    manualJournalId: number,
    trx?: Knex.Transaction,
  ): Promise<void> => {
    return this.ledgerStorage.deleteByReference(
      manualJournalId,
      'Journal',
      trx,
    );
  };
}
