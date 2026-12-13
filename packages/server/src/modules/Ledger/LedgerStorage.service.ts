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
import { ERRORS as BANK_RECONCILIATION_ERRORS } from '../BankingReconciliation/constants';
import { ServiceError } from '../Items/ServiceError';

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
   * Deletes the given ledger and revert balances.
   * @param {number} tenantId
   * @param {ILedger} ledger
   * @param {Knex.Transaction} trx
   * @returns {Promise<void>}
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

    // Reconciled journal entries are immutable until the reconciliation is
    // undone; deleting them would silently break the reconciliation relation.
    if (deletedEntryIds.length > 0) {
      const reconciled = await this.reconciliationTransactionModel()
        .query(trx)
        .whereIn('accountTransactionId', deletedEntryIds)
        .select('reconciliationId')
        .first();

      if (reconciled) {
        throw new ServiceError(
          BANK_RECONCILIATION_ERRORS.BANK_RECONCILIATION_TRANSACTION_LOCKED,
          'This transaction belongs to a completed reconciliation. Undo the reconciliation before editing or deleting it.',
          { reconciliationId: reconciled.reconciliationId },
        );
      }
    }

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
   * Deletes the ledger entries by the given reference.
   * @param {number | number[]} referenceId - The reference ID.
   * @param {string | string[]} referenceType - The reference type.
   * @param {Knex.Transaction} trx - The knex transaction.
   */
  public deleteByReference = async (
    referenceId: number | number[],
    referenceType: string | string[],
    trx?: Knex.Transaction,
  ) => {
    // Retrieves the transactions of the given reference. Locking read so a
    // concurrent delete of the same reference sees the rows already removed.
    const transactions = await this.accountTransactionModel()
      .query(trx)
      .modify('filterByReference', referenceId, referenceType)
      .forUpdate()
      .withGraphFetched('account');

    // Creates a new ledger from transaction and reverse the entries.
    const reversedLedger = Ledger.fromTransactions(transactions).reverse();

    // Deletes and reverts the balances.
    await this.delete(reversedLedger, trx);
  };
}
