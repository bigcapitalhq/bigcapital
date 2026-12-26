import * as R from 'ramda';
import * as moment from 'moment';
import * as bluebird from 'bluebird';
import * as uniqid from 'uniqid';
import { entries, groupBy, isEmpty } from 'lodash';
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
    const transformedDTOs = plaidTranasctions.map((plaidTransaction) =>
      // Plaid's Transaction type and the helper's TransactionBase differ only in optional fields.
      transformPlaidTrxsToCashflowCreate(
        cashflowAccount.id,
        plaidTransaction as any,
      ),
    );

    // Plaid sends a transaction again under "modified" when it changes one it
    // sent before, and the sync passes added + modified here. Keep one DTO per
    // Plaid id (the last one wins, i.e. the modified version), update a line
    // that is already stored, and insert only new ones.
    const dtoByPlaidId = new Map<string, any>();
    const dtosWithoutId: any[] = [];
    transformedDTOs.forEach((dto) => {
      if (dto.plaidTransactionId) {
        dtoByPlaidId.set(dto.plaidTransactionId, dto);
      } else {
        dtosWithoutId.push(dto);
      }
    });
    const existingByPlaidId = await this.getExistingByPlaidId(
      Array.from(dtoByPlaidId.keys()),
      trx,
    );
    const uncategorizedTransDTOs = [...dtosWithoutId];

    for (const [plaidId, dto] of dtoByPlaidId) {
      const existing = existingByPlaidId.get(plaidId);
      if (existing) {
        await this.updateExistingTransaction(existing, dto, trx);
      } else {
        uncategorizedTransDTOs.push(dto);
      }
    }

    // Creating account transaction queue.
    await bluebird.map(
      uncategorizedTransDTOs,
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
   * Retrieves the stored bank lines with the given Plaid transaction ids, keyed
   * by the exact id. Plaid ids are case-sensitive and the database may compare
   * them without case, so the keys are compared again here.
   * @param {string[]} plaidTransactionIds - Plaid transaction ids.
   * @param {Knex.Transaction} trx - Knex transaction.
   * @returns {Promise<Map<string, UncategorizedBankTransaction>>}
   */
  private async getExistingByPlaidId(
    plaidTransactionIds: string[],
    trx?: Knex.Transaction,
  ): Promise<Map<string, UncategorizedBankTransaction>> {
    const byId = new Map<string, UncategorizedBankTransaction>();
    if (plaidTransactionIds.length === 0) {
      return byId;
    }
    const wanted = new Set(plaidTransactionIds);
    const rows = await this.uncategorizedBankTransactionModel()
      .query(trx)
      .whereIn('plaidTransactionId', plaidTransactionIds)
      .withGraphFetched('matchedBankTransactions');

    rows.forEach((row) => {
      if (
        wanted.has(row.plaidTransactionId) &&
        !byId.has(row.plaidTransactionId)
      ) {
        byId.set(row.plaidTransactionId, row);
      }
    });
    return byId;
  }

  /**
   * Applies Plaid's modified version of a transaction to the stored bank line.
   * A line that is already categorized or matched is left as it is, since its
   * entry in the books was made from what it said then.
   * @param {UncategorizedBankTransaction} existing - The stored bank line.
   * @param {any} dto - The transformed Plaid transaction.
   * @param {Knex.Transaction} trx - Knex transaction.
   * @returns {Promise<void>}
   */
  private async updateExistingTransaction(
    existing: UncategorizedBankTransaction,
    dto: any,
    trx?: Knex.Transaction,
  ): Promise<void> {
    if (
      existing.categorized ||
      !isEmpty((existing as any).matchedBankTransactions)
    ) {
      return;
    }
    const patch: Record<string, any> = {};
    const sameDate = (a: any, b: any) =>
      moment(a).format('YYYY-MM-DD') === moment(b).format('YYYY-MM-DD');

    if (!sameDate(existing.date, dto.date)) patch.date = dto.date;
    if (Number(existing.amount) !== Number(dto.amount))
      patch.amount = dto.amount;
    if ((existing.description ?? null) !== (dto.description ?? null)) {
      patch.description = dto.description;
    }
    if ((existing.payee ?? null) !== (dto.payee ?? null))
      patch.payee = dto.payee;
    if ((existing.referenceNo ?? null) !== (dto.referenceNo ?? null)) {
      patch.referenceNo = dto.referenceNo;
    }
    if (!!existing.pending !== !!dto.pending) patch.pending = !!dto.pending;

    if (isEmpty(patch)) {
      return;
    }
    await this.uncategorizedBankTransactionModel()
      .query(trx)
      .findById(existing.id)
      .patch(patch);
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
