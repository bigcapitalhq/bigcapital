import * as R from 'ramda';
import * as bluebird from 'bluebird';
import * as uniqid from 'uniqid';
import { entries, groupBy, isEmpty, keyBy, values } from 'lodash';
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
    const transformToPlaidAccounts = R.curry(
      transformPlaidAccountToCreateAccount,
    )(item, institution);
    const accountCreateDTOs = R.map(transformToPlaidAccounts)(plaidAccounts);

    await bluebird.map(
      accountCreateDTOs,
      (createAccountDTO: any) => this.syncBankAccount(createAccountDTO, trx),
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
   * Synsc the Plaid transactions to the system GL entries.
   * @param {number} plaidAccountId - Plaid account ID.
   * @param {PlaidTransaction[]} plaidTranasctions - Plaid transactions
   * @return {Promise<void>}
   */
  public async syncAccountTranactions(
    plaidAccountId: number,
    plaidTranasctions: PlaidTransaction[],
    trx?: Knex.Transaction,
  ): Promise<void> {
    const batch = uniqid();
    const cashflowAccount = await this.accountModel()
      .query(trx)
      .findOne({ plaidAccountId })
      .throwIfNotFound();

    // Transformes the Plaid transactions to cashflow create DTOs.
    const transformTransaction = R.curry(transformPlaidTrxsToCashflowCreate)(
      cashflowAccount.id,
    );
    // One DTO per Plaid transaction id. The last one wins, since modified
    // transactions come after the added ones.
    const uncategorizedTransDTOs: CreateUncategorizedTransactionDTO[] = values(
      keyBy(
        R.map(transformTransaction)(plaidTranasctions),
        'plaidTransactionId',
      ),
    );
    // Plaid delivers a transaction again when it is modified, and also when
    // its cursor did not move yet, so the stored ones are updated in place.
    const storedTransactions = await this.uncategorizedBankTransactionModel()
      .query(trx)
      .whereIn(
        'plaidTransactionId',
        uncategorizedTransDTOs.map((dto) => dto.plaidTransactionId),
      )
      .withGraphFetched('matchedBankTransactions');
    const storedByPlaidId = keyBy(storedTransactions, 'plaidTransactionId');

    await bluebird.map(
      uncategorizedTransDTOs.filter(
        (dto) => storedByPlaidId[dto.plaidTransactionId],
      ),
      (uncategoriedDTO) =>
        this.updateSyncedTransaction(
          storedByPlaidId[uncategoriedDTO.plaidTransactionId],
          uncategoriedDTO,
          trx,
        ),
      { concurrency: 1 },
    );
    // Creating account transaction queue.
    await bluebird.map(
      uncategorizedTransDTOs.filter(
        (dto) => !storedByPlaidId[dto.plaidTransactionId],
      ),
      (uncategoriedDTO) =>
        this.createUncategorizedTransaction.create(
          { ...uncategoriedDTO, batch },
          trx,
        ),
      { concurrency: 1 },
    );
    // Triggers `onPlaidTransactionsSynced` event.
    await this.eventPublisher.emitAsync(events.plaid.onTransactionsSynced, {
      plaidAccountId,
      batch,
      trx,
    } as IPlaidTransactionsSyncedEventPayload);
  }

  /**
   * Updates the stored uncategorized transaction of a Plaid transaction that
   * was delivered again. Categorized, matched and excluded transactions are
   * left as they are.
   * @param {UncategorizedBankTransaction} storedTransaction - Stored transaction.
   * @param {CreateUncategorizedTransactionDTO} uncategorizedDTO - Synced values.
   * @param {Knex.Transaction} trx - Knex transaction.
   * @returns {Promise<void>}
   */
  private async updateSyncedTransaction(
    storedTransaction: UncategorizedBankTransaction,
    uncategorizedDTO: CreateUncategorizedTransactionDTO,
    trx?: Knex.Transaction,
  ): Promise<void> {
    if (
      storedTransaction.categorized ||
      storedTransaction.categorizeRefId ||
      storedTransaction.excludedAt ||
      !isEmpty(storedTransaction.matchedBankTransactions)
    ) {
      return;
    }
    const pending = !!uncategorizedDTO.pending;

    await this.uncategorizedBankTransactionModel()
      .query(trx)
      .findById(storedTransaction.id)
      .patch({
        date: uncategorizedDTO.date,
        amount: uncategorizedDTO.amount,
        description: uncategorizedDTO.description,
        payee: uncategorizedDTO.payee,
        pending,
        pendingPlaidTransactionId: uncategorizedDTO.pendingPlaidTransactionId,
      });
    // Pending transactions are not counted in the account's uncategorized
    // transactions, so a change of the pending flag changes the count.
    if (pending !== !!storedTransaction.pending) {
      await this.accountModel()
        .query(trx)
        .findById(storedTransaction.accountId)
        .increment('uncategorizedTransactions', pending ? -1 : 1);
    }
  }

  /**
   * Syncs the accounts transactions in paraller under controlled concurrency.
   * @param {PlaidTransaction[]} plaidTransactions
   * @return {Promise<void>}
   */
  public async syncAccountsTransactions(
    plaidAccountsTransactions: PlaidTransaction[],
    trx?: Knex.Transaction,
  ): Promise<void> {
    const groupedTrnsxByAccountId = entries(
      groupBy(plaidAccountsTransactions, 'account_id'),
    );
    await bluebird.map(
      groupedTrnsxByAccountId,
      ([plaidAccountId, plaidTransactions]: [number, PlaidTransaction[]]) => {
        return this.syncAccountTranactions(
          plaidAccountId,
          plaidTransactions,
          trx,
        );
      },
      { concurrency: CONCURRENCY_ASYNC },
    );
  }

  /**
   * Syncs the removed Plaid transactions ids from the cashflow system transactions.
   * @param {string[]} plaidTransactionsIds - Plaid Transactions IDs.
   */
  public async syncRemoveTransactions(
    plaidTransactionsIds: string[],
    trx?: Knex.Transaction,
  ) {
    const uncategorizedTransactions =
      await this.uncategorizedBankTransactionModel()
        .query(trx)
        .whereIn('plaidTransactionId', plaidTransactionsIds);
    const uncategorizedTransactionsIds = uncategorizedTransactions.map(
      (trans) => trans.id,
    );
    await bluebird.map(
      uncategorizedTransactionsIds,
      (uncategorizedTransactionId: number) =>
        this.removePendingTransaction.removePendingTransaction(
          uncategorizedTransactionId,
          trx,
        ),
      { concurrency: CONCURRENCY_ASYNC },
    );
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
