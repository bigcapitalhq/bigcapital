import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { ILedger } from './types/Ledger.types';
import { LedgerContactsBalanceStorage } from './LedgerContactStorage.service';
import { LedegrAccountsStorage } from './LedgetAccountStorage.service';
import { LedgerEntriesStorageService } from './LedgerEntriesStorage.service';
import { AccountTransaction } from '../Accounts/models/AccountTransaction.model';
import { Ledger } from './Ledger';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import {
  runAfterCommit,
  runAfterTransaction,
} from '../Tenancy/TenancyDB/TransactionsHooks';
import { LedgerClickHouseSink } from '../Analytics/services/LedgerClickHouseSink.service';
import { BankReconciliationTransaction } from '../BankingReconciliation/models/BankReconciliationTransaction';
import { reconciliationLockedError } from '../BankingReconciliation/reconciliationLockedError';

@Injectable()
export class LedgerStorageService {
  /**
   * @param {LedgerContactsBalanceStorage} ledgerContactsBalance - Ledger contacts balance storage.
   * @param {LedegrAccountsStorage} ledgerAccountsBalance - Ledger accounts balance storage.
   * @param {LedgerEntriesStorageService} ledgerEntriesService - Ledger entries storage service.
   */
  constructor(
    private ledgerContactsBalance: LedgerContactsBalanceStorage,
    private ledgerAccountsBalance: LedegrAccountsStorage,
    private ledgerEntriesService: LedgerEntriesStorageService,

    @Inject(AccountTransaction.name)
    private accountTransactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,

    @Inject(BankReconciliationTransaction.name)
    private reconciliationTransactionModel: TenantModelProxy<
      typeof BankReconciliationTransaction
    >,

    private ledgerClickHouseSink: LedgerClickHouseSink,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Commit the ledger to the storage layer as one unit-of-work.
   * @param {ILedger} ledger
   * @returns {Promise<void>}
   */
  public commit = async (
    ledger: ILedger,
    trx?: Knex.Transaction,
  ): Promise<void> => {
    const tasks = [
      // Saves the ledger entries.
      this.ledgerEntriesService.saveEntries(ledger, trx),

      // Mutates the associated accounts balances.
      this.ledgerAccountsBalance.saveAccountsBalance(ledger, trx),

      // Mutates the associated contacts balances.
      this.ledgerContactsBalance.saveContactsBalance(ledger, trx),
    ];
    await Promise.all(tasks);

    // Queues the ledger deltas only once the transaction commits, so a
    // rolled back ledger never reaches the analytics store.
    runAfterCommit(trx, () =>
      this.ledgerClickHouseSink.onLedgerCommitted(ledger),
    );
    this.notifyLedgerChanged(trx);
  };

  /**
   * Locks the current postings before reading the links that protect them.
   */
  public async getReconciledReferenceEntries(
    referenceId: number,
    referenceType: string,
    trx: Knex.Transaction,
  ): Promise<BankReconciliationTransaction[]> {
    const entries = await this.accountTransactionModel()
      .query(trx)
      .modify('filterByReference', referenceId, referenceType)
      .select('id')
      .forUpdate();

    if (!entries.length) return [];

    return this.reconciliationLinks(
      entries.map((entry) => entry.id),
      trx,
    );
  }

  /**
   * Rejects a full rewrite or deletion when any existing posting is reconciled.
   */
  public async validateReferenceNotReconciled(
    referenceId: number,
    referenceType: string,
    trx: Knex.Transaction,
  ): Promise<void> {
    const [link] = await this.getReconciledReferenceEntries(
      referenceId,
      referenceType,
      trx,
    );
    if (link) throw reconciliationLockedError(link.reconciliationId);
  }

  /**
   * Reads current reconciliation links using the same lock order as posting deletion.
   */
  private reconciliationLinks(entryIds: number[], trx?: Knex.Transaction) {
    return this.reconciliationTransactionModel()
      .query(trx)
      .whereIn('accountTransactionId', entryIds)
      .select(
        'reconciliationId',
        'accountTransactionId',
        'accountId',
        'transactionIndex',
      )
      .forUpdate();
  }

  /**
   * Rejects changes to ledger entries linked to a completed reconciliation.
   */
  private async validateEntriesNotReconciled(
    entryIds: number[],
    trx?: Knex.Transaction,
  ): Promise<void> {
    if (!entryIds.length) return;
    const link = await this.reconciliationLinks(entryIds, trx).first();
    if (link) throw reconciliationLockedError(link.reconciliationId);
  }

  /**
   * Deletes the ledger entries and reverses their balances.
   */
  public delete = async (ledger: ILedger, trx?: Knex.Transaction) => {
    // Retrieves the deleted rows before the deletion to sync them to
    // the ClickHouse analytics store.
    const deletedEntryIds = ledger
      .getEntries()
      .filter((entry) => Boolean(entry.entryId))
      .map((entry) => entry.entryId);

    const deletedRows =
      deletedEntryIds.length > 0
        ? await this.accountTransactionModel()
            .query(trx)
            .whereIn('id', deletedEntryIds)
            .forUpdate()
            .select('accountId', 'credit', 'debit', 'basis')
        : [];

    await this.validateEntriesNotReconciled(deletedEntryIds, trx);

    const tasks = [
      // Deletes the ledger entries.
      this.ledgerEntriesService.deleteEntries(ledger, trx),

      // Mutates the associated accounts balances.
      this.ledgerAccountsBalance.saveAccountsBalance(ledger, trx),

      // Mutates the associated contacts balances.
      this.ledgerContactsBalance.saveContactsBalance(ledger, trx),
    ];
    await Promise.all(tasks);

    // A later failure in the same batch can still roll back the deletion,
    // so the negated deltas are queued only once the transaction commits.
    runAfterCommit(trx, () =>
      this.ledgerClickHouseSink.onLedgerDeleted(deletedRows),
    );
    this.notifyLedgerChanged(trx);
  };

  private notifyLedgerChanged(trx?: Knex.Transaction): void {
    runAfterTransaction(trx, () =>
      this.eventEmitter.emit(events.ledger.onChanged),
    );
  }

  /**
   * Reverses the postings for a reference, leaving retained GL rows and their balances intact.
   * @param {number | number[]} referenceId - The reference ID.
   * @param {string | string[]} referenceType - The reference type.
   * @param {Knex.Transaction} trx - The knex transaction.
   */
  public deleteByReference = async (
    referenceId: number | number[],
    referenceType: string | string[],
    trx?: Knex.Transaction,
    retainedEntryIds: number[] = [],
  ) => {
    // Retrieves the transactions of the given reference. Locking read so a
    // concurrent delete of the same reference sees the rows already removed.
    const query = this.accountTransactionModel()
      .query(trx)
      .modify('filterByReference', referenceId, referenceType)
      .forUpdate()
      .withGraphFetched('account');
    if (retainedEntryIds.length) query.whereNotIn('id', retainedEntryIds);
    const transactions = await query;

    // Creates a new ledger from transaction and reverse the entries.
    const reversedLedger = Ledger.fromTransactions(transactions).reverse();

    // Deletes and reverts the balances.
    await this.delete(reversedLedger, trx);
  };
}
