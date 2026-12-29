import { Inject, Injectable, Scope } from '@nestjs/common';
import * as A from 'fp-ts/Array';
import { pipe } from 'fp-ts/function';
import * as moment from 'moment';
import { ModelObject } from 'objection';
import { ACCOUNT_TYPES } from '@/constants/accounts';
import { Budget } from '@/modules/EE/Budgets/models/Budget';
import { BudgetEntry } from '@/modules/EE/Budgets/models/BudgetEntry';
import {
  BUDGET_ACCOUNT_ROOT_TYPES,
  BudgetType,
} from '@/modules/EE/Budgets/types/Budgets.types';
import { Account } from '@/modules/Accounts/models/Account.model';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { WithAccountingBasis } from '@/modules/FinancialStatements/common/AccountingBasisService';
import { statementTransactionsQuery } from '@/modules/FinancialStatements/common/statementTransactionsQuery';
import { IBudgetVsActualQuery } from './BudgetVsActual.types';
import { resolveBudgetVsActualDateRange } from './utils';

@Injectable({ scope: Scope.TRANSIENT })
export class BudgetVsActualRepository {
  @Inject(Budget.name)
  public budgetModel: TenantModelProxy<typeof Budget>;

  @Inject(BudgetEntry.name)
  public budgetEntryModel: TenantModelProxy<typeof BudgetEntry>;

  @Inject(AccountTransaction.name)
  public accountTransactionModel: TenantModelProxy<typeof AccountTransaction>;

  @Inject(Account.name)
  public accountModel: TenantModelProxy<typeof Account>;

  /**
   * The report query.
   */
  public query: WithAccountingBasis<IBudgetVsActualQuery>;

  /**
   * The report budget.
   */
  public budget: ModelObject<Budget>;

  /**
   * The budget entries of the report.
   */
  public budgetEntries: ModelObject<BudgetEntry>[] = [];

  /** Account IDs included in the selected budget. */
  public budgetAccountIds: ReadonlySet<number> = new Set();

  /**
   * The actual transactions of the report grouped by account and month.
   */
  public actualTransactions: ModelObject<AccountTransaction>[] = [];

  public actualOpeningTransactions: ModelObject<AccountTransaction>[] = [];

  /**
   * The accounts of the report.
   */
  public accounts: ModelObject<Account>[] = [];

  public statementAccounts: ModelObject<Account>[] = [];

  /**
   * Sets the report filter query.
   */
  public setFilter(query: WithAccountingBasis<IBudgetVsActualQuery>): void {
    this.query = query;
  }

  /**
   * Async report repository initialization.
   */
  public asyncInitialize = async (): Promise<void> => {
    await this.initBudget();
    this.initQuery();
    await this.initBudgetEntries();
    await this.initBudgetAccountIds();
    if (!this.budget.budgetType) {
      await this.initActualTransactions();
    }
    await this.initAccounts();
  };

  /**
   * Loads full budget membership when the report filters by budget accounts.
   */
  private initBudgetAccountIds = async (): Promise<void> => {
    const entries = this.query.budgetAccounts
      ? await this.budgetEntryModel()
          .query()
          .where('budgetId', this.budget.id)
          .distinct('accountId')
      : this.budgetEntries;

    this.budgetAccountIds = new Set(entries.map(({ accountId }) => accountId));
  };

  /**
   * Initialize the report budget.
   */
  private initBudget = async (): Promise<void> => {
    this.budget = await this.budgetModel()
      .query()
      .findById(this.query.budgetId)
      .throwIfNotFound();
  };

  /**
   * Resolve the report dates using the selected budget.
   */
  private initQuery = (): void => {
    this.query = {
      ...this.query,
      ...resolveBudgetVsActualDateRange(this.query, this.budget),
    };
  };

  /**
   * Initialize the budget entries of the report.
   */
  private initBudgetEntries = async (): Promise<void> => {
    // Entries before the report start contribute to the opening budget balance.
    const fromDate =
      this.budget.budgetType === BudgetType.BalanceSheet
        ? this.budget.fromDate
        : this.query.fromDate;

    this.budgetEntries = await this.budgetEntryModel()
      .query()
      .where('budgetId', this.budget.id)
      .where(
        'date',
        '>=',
        moment(fromDate).startOf('month').format('YYYY-MM-DD'),
      )
      .where(
        'date',
        '<=',
        moment(this.query.toDate).endOf('month').format('YYYY-MM-DD'),
      )
      .withGraphFetched('account');
  };

  /**
   * Initialize the actual transactions of the report.
   */
  private initActualTransactions = async (): Promise<void> => {
    const { basis, branchesIds, fromDate, toDate } = this.query;
    const balanceSheetAccounts = this.accountModel()
      .query()
      .select('id')
      .whereIn(
        'accountType',
        this.getStatementAccountTypes(BudgetType.BalanceSheet),
      );

    [this.actualTransactions, this.actualOpeningTransactions] =
      await Promise.all([
        statementTransactionsQuery(this.accountTransactionModel, {
          basis,
          branchesIds,
          fromDate,
          toDate,
          groupBy: 'month',
        }),
        statementTransactionsQuery(this.accountTransactionModel, {
          basis,
          branchesIds,
          toDate: moment(fromDate).subtract(1, 'day'),
        }).whereIn('accountId', balanceSheetAccounts),
      ]);
  };

  /**
   * Resolves the chart account types allowed under the budget's root account types.
   */
  private getStatementAccountTypes = (
    budgetType: BudgetType | null,
  ): string[] | undefined => {
    const rootTypes = BUDGET_ACCOUNT_ROOT_TYPES[budgetType];
    return rootTypes
      ? pipe(
          ACCOUNT_TYPES,
          A.filter(({ rootType }) => rootTypes.includes(rootType)),
          A.map(({ key }) => key),
        )
      : undefined;
  };

  /**
   * Loads the chart and indexes the accounts budgeted in typed statements.
   */
  private initAccounts = async (): Promise<void> => {
    this.statementAccounts = [];
    const accountsQuery = this.accountModel().query().orderBy('code', 'ASC');
    const accountTypes = this.getStatementAccountTypes(this.budget.budgetType);

    if (!accountTypes) {
      this.accounts = await accountsQuery;
      return;
    }

    this.statementAccounts = await accountsQuery.whereIn(
      'accountType',
      accountTypes,
    );
    this.accounts = A.filter(({ id }: ModelObject<Account>) =>
      this.budgetAccountIds.has(id),
    )(this.statementAccounts);
  };
}
