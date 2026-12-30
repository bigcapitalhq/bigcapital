import * as bluebird from 'bluebird';
import * as uniqid from 'uniqid';
import { groupBy, isEmpty } from 'lodash';
import {
  AccountBase as PlaidAccountBase,
  Item as PlaidItem,
  Institution as PlaidInstitution,
  Transaction as PlaidTransaction,
} from 'plaid';
import {
  transformPlaidAccountToCreateAccount,
  transformPlaidTrxsToCashflowCreate,
} from '../utils';
import { Knex } from 'knex';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ExcludeBankTransactionService } from '@/modules/BankingTransactionsExclude/commands/ExcludeBankTransaction.service';
import {
  categorizedBankChanges,
  openBankChanges,
} from './PlaidTransactionChanges';
import { RemovePendingUncategorizedTransaction } from '../../BankingTransactions/commands/RemovePendingUncategorizedTransaction.service';
import { CreateAccountService } from '../../Accounts/CreateAccount.service';
import { Account } from '../../Accounts/models/Account.model';
import { events } from '@/common/events/events';
import { PlaidItem as PlaidItemModel } from '../models/PlaidItem';
import { IAccountCreateDTO } from '@/interfaces/Account';
import { IPlaidTransactionsSyncedEventPayload } from '../types/BankingPlaid.types';
import { CreateUncategorizedTransactionDTO } from '../../BankingCategorize/types/BankingCategorize.types';
import { UncategorizedBankTransaction } from '../../BankingTransactions/models/UncategorizedBankTransaction';
import { Inject, Injectable } from '@nestjs/common';
import { CreateUncategorizedTransactionService } from '@/modules/BankingCategorize/commands/CreateUncategorizedTransaction.service';
import { TenantModelProxy } from '../../System/models/TenantBaseModel';

const CONCURRENCY_ASYNC = 10;

@Injectable()
export class PlaidSyncDb {
  constructor(
    private readonly createAccountService: CreateAccountService,
    private readonly createUncategorizedTransaction: CreateUncategorizedTransactionService,
    private readonly removePendingTransaction: RemovePendingUncategorizedTransaction,
    private readonly excludeTransaction: ExcludeBankTransactionService,
    private readonly eventPublisher: EventEmitter2,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,

    @Inject(PlaidItemModel.name)
    private readonly plaidItemModel: TenantModelProxy<typeof PlaidItemModel>,

    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransactionModel: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
  ) {}

  /**
   * Syncs the Plaid bank account.
   * @param {IAccountCreateDTO} createBankAccountDTO
   * @param {Knex.Transaction} trx
   * @returns {Promise<void>}
   */
  public async syncBankAccount(
    createBankAccountDTO: IAccountCreateDTO,
    trx?: Knex.Transaction,
  ) {
    const plaidAccount = await this.accountModel()
      .query(trx)
      .findOne('plaidAccountId', createBankAccountDTO.plaidAccountId);
    // Can't continue if the Plaid account is already created.
    if (plaidAccount) {
      return;
    }
    await this.createAccountService.createAccount(createBankAccountDTO, trx, {
      ignoreUniqueName: true,
      ignoreAccountCode: true,
    });
  }

  /**
   * Syncs the plaid accounts to the system accounts.
   * @param {PlaidAccount[]} plaidAccounts
   * @returns {Promise<void>}
   */
  public async syncBankAccounts(
    plaidAccounts: PlaidAccountBase[],
    institution: PlaidInstitution,
    item: PlaidItem,
    trx?: Knex.Transaction,
  ): Promise<void> {
    await bluebird.map(
      plaidAccounts,
      /** Sync each linked account within the item transaction. */
      (account) =>
        this.syncBankAccount(
          transformPlaidAccountToCreateAccount(item, institution, account),
          trx,
        ),
      { concurrency: CONCURRENCY_ASYNC },
    );
  }

  /**
   * Caches the Plaid institution display metadata on the given item. The
   * metadata is only written when it changed since the last sync (e.g. after
   * the bank rebranded).
   * @param {PlaidItemModel} plaidItem - The Plaid item.
   * @param {PlaidInstitution} institution - The Plaid institution.
   * @param {Knex.Transaction} trx - Knex transaction.
   * @returns {Promise<void>}
   */
  public async syncPlaidItemInstitution(
    plaidItem: PlaidItemModel,
    institution: PlaidInstitution,
    trx?: Knex.Transaction,
  ): Promise<void> {
    const patch: Partial<PlaidItemModel> = {};

    if (
      institution.name &&
      institution.name !== plaidItem.plaidInstitutionName
    ) {
      patch.plaidInstitutionName = institution.name;
    }
    if (
      institution.logo &&
      institution.logo !== plaidItem.plaidInstitutionLogo
    ) {
      patch.plaidInstitutionLogo = institution.logo;
    }
    // Never blank the cached logo when Plaid doesn't return one.
    if (isEmpty(patch)) {
      return;
    }
    await this.plaidItemModel()
      .query(trx)
      .findOne({ plaidItemId: plaidItem.plaidItemId })
      .patch(patch);
  }

  /**
   * Lock rows before checking for categorization, exclusion and matching so a concurrent
   * decision cannot be overwritten by the bank. Keep ambiguous legacy IDs untouched.
   */
  private async lockTransactions(
    ids: string[],
    trx?: Knex.Transaction,
  ): Promise<Map<string, UncategorizedBankTransaction | null>> {
    const rows = await this.uncategorizedBankTransactionModel()
      .query(trx)
      .whereIn('plaidTransactionId', ids)
      .orderBy('id')
      .forUpdate()
      .withGraphFetched('matchedBankTransactions')
      .modifyGraph(
        'matchedBankTransactions',
        /** Read committed match links under the same lock as the feed. */
        (matches) => matches.forUpdate(),
      );
    const byId = new Map<string, UncategorizedBankTransaction | null>();
    for (const row of rows) {
      const id = row.plaidTransactionId;
      byId.set(id, byId.has(id) ? null : row);
    }
    return byId;
  }

  /**
   * Syncs new and changed bank transactions for one Plaid account.
   * @param plaidAccountId - Plaid account ID.
   * @param plaidTransactions - Plaid transactions.
   * @param trx - The transaction holding the Plaid item lock.
   */
  private async syncAccountTransactions(
    plaidAccountId: string,
    plaidTransactions: PlaidTransaction[],
    trx?: Knex.Transaction,
  ): Promise<void> {
    const batch = uniqid();
    const cashflowAccount = await this.accountModel()
      .query(trx)
      .findOne({ plaidAccountId })
      .throwIfNotFound();

    /*
     * Transform the Plaid transactions to cashflow create DTOs, one per Plaid
     * transaction id. The last one wins, since modified transactions come after
     * the added ones.
     */
    const incoming = new Map<string, CreateUncategorizedTransactionDTO>();
    for (const transaction of plaidTransactions) {
      incoming.set(
        transaction.transaction_id,
        transformPlaidTrxsToCashflowCreate(cashflowAccount.id, transaction),
      );
    }
    /*
     * Plaid delivers a transaction again when it is modified, and also when
     * its cursor did not move yet, so the stored ones are updated in place.
     */
    const stored = await this.lockTransactions([...incoming.keys()], trx);
    let inserted = false;
    for (const [id, dto] of incoming) {
      const row = stored.get(id);
      if (row === undefined) {
        const created = await this.createUncategorizedTransaction.create(
          { ...dto, batch },
          trx,
        );
        // A concurrent insert may have returned a row belonging to another batch.
        if (created.batch === batch) {
          inserted = true;
        }
      } else if (row?.accountId === cashflowAccount.id) {
        await this.updateSyncedTransaction(row, dto, trx);
      }
    }
    // Trigger `onPlaidTransactionsSynced` only when there is a new batch to recognize.
    if (inserted) {
      await this.eventPublisher.emitAsync(events.plaid.onTransactionsSynced, {
        plaidAccountId,
        batch,
        trx,
      } satisfies IPlaidTransactionsSyncedEventPayload);
    }
  }

  /**
   * Update an open transaction or record a correction alongside a categorized
   * transaction, leaving matched and excluded transactions untouched.
   * @param stored - Locked feed row.
   * @param incoming - Latest values, or null when removed by Plaid.
   * @param trx - Knex transaction.
   */
  private async updateSyncedTransaction(
    stored: UncategorizedBankTransaction,
    incoming: CreateUncategorizedTransactionDTO | null,
    trx?: Knex.Transaction,
  ): Promise<void> {
    if (stored.excludedAt || stored.matchedBankTransactions?.length) return;

    const categorized =
      stored.categorized ||
      stored.categorizeRefId != null ||
      stored.categorizeRefType != null;
    if (!categorized && !incoming) {
      if (stored.pending) {
        await this.removePendingTransaction.removePendingTransaction(
          stored.id,
          trx,
        );
      } else {
        await this.excludeTransaction.excludeBankTransaction(stored.id, trx);
      }
      return;
    }

    const changes = categorized
      ? categorizedBankChanges(stored, incoming)
      : openBankChanges(stored, incoming);
    if (isEmpty(changes)) return;

    await this.uncategorizedBankTransactionModel()
      .query(trx)
      .findById(stored.id)
      .patch(changes);
    /*
     * Pending transactions are not counted in the account's uncategorized
     * transactions, so a change of the pending flag changes the count.
     */
    if (changes.pending !== undefined && changes.pending !== !!stored.pending) {
      await this.accountModel()
        .query(trx)
        .findById(stored.accountId)
        .increment('uncategorizedTransactions', changes.pending ? -1 : 1);
    }
  }

  /**
   * Syncs the accounts transactions in parallel under controlled concurrency.
   * @param plaidAccountsTransactions - Plaid transactions.
   */
  public async syncAccountsTransactions(
    plaidAccountsTransactions: PlaidTransaction[],
    trx?: Knex.Transaction,
  ): Promise<void> {
    const byAccount = groupBy(plaidAccountsTransactions, 'account_id');
    await bluebird.map(
      Object.entries(byAccount),
      /** Process one group within the item sync transaction. */
      ([plaidAccountId, plaidTransactions]) =>
        this.syncAccountTransactions(plaidAccountId, plaidTransactions, trx),
      { concurrency: CONCURRENCY_ASYNC },
    );
  }

  /**
   * Apply Plaid removals under the same eligibility checks as modified rows.
   * @param plaidTransactionIds - Plaid transaction IDs.
   */
  public async syncRemoveTransactions(
    plaidTransactionIds: string[],
    trx?: Knex.Transaction,
  ) {
    if (!plaidTransactionIds.length) return;
    const ids = [...new Set(plaidTransactionIds)];
    const stored = await this.lockTransactions(ids, trx);
    for (const id of ids) {
      // MariaDB can return extra rows when IDs differ only by trailing spaces.
      const row = stored.get(id);
      if (row) await this.updateSyncedTransaction(row, null, trx);
    }
  }

  /**
   * Syncs the Plaid item last transaction cursor.
   * @param {string} itemId - Plaid item ID.
   * @param {string} lastCursor - Last transaction cursor.
   * @return {Promise<void>}
   */
  public async syncTransactionsCursor(
    plaidItemId: string,
    lastCursor: string,
    trx?: Knex.Transaction,
  ): Promise<void> {
    await this.plaidItemModel()
      .query(trx)
      .findOne({ plaidItemId })
      .patch({ lastCursor });
  }

  /**
   * Updates the last feeds updated at of the given Plaid accounts ids.
   * @param {string[]} plaidAccountIds - Plaid accounts ids.
   * @return {Promise<void>}
   */
  public async updateLastFeedsUpdatedAt(
    plaidAccountIds: string[],
    trx?: Knex.Transaction,
  ): Promise<void> {
    await this.accountModel()
      .query(trx)
      .whereIn('plaid_account_id', plaidAccountIds)
      .patch({
        lastFeedsUpdatedAt: new Date(),
      });
  }

  /**
   * Updates the accounts feed active status of the given Plaid accounts ids.
   * @param {number[]} plaidAccountIds - Plaid accounts ids.
   * @param {boolean} isFeedsActive - Feeds active status.
   * @returns {Promise<void>}
   */
  public async updateAccountsFeedsActive(
    plaidAccountIds: string[],
    isFeedsActive: boolean = true,
    trx?: Knex.Transaction,
  ): Promise<void> {
    await this.accountModel()
      .query(trx)
      .whereIn('plaid_account_id', plaidAccountIds)
      .patch({
        isFeedsActive,
      });
  }

  /**
   * Updates the bank balance of the accounts linked to the given Plaid
   * accounts, which is otherwise only set when the account is created.
   * @param {PlaidAccountBase[]} plaidAccounts - Plaid accounts.
   * @param {Knex.Transaction} trx - Knex transaction.
   * @returns {Promise<void>}
   */
  public async updateAccountsBankBalance(
    plaidAccounts: PlaidAccountBase[],
    trx?: Knex.Transaction,
  ): Promise<void> {
    const balancedPlaidAccounts = plaidAccounts.filter(
      (plaidAccount) => plaidAccount.balances.current !== null,
    );
    await bluebird.map(
      balancedPlaidAccounts,
      (plaidAccount) =>
        this.accountModel()
          .query(trx)
          .where('plaid_account_id', plaidAccount.account_id)
          .patch({ bankBalance: plaidAccount.balances.current }),
      { concurrency: CONCURRENCY_ASYNC },
    );
  }
}
