import * as A from 'fp-ts/Array';
import * as O from 'fp-ts/Option';
import { pipe } from 'fp-ts/function';
import { sumBy } from 'lodash';
import * as moment from 'moment';
import { ModelObject } from 'objection';
import { Account } from '@/modules/Accounts/models/Account.model';
import { BudgetType } from '@/modules/Budgets/types/Budgets.types';
import { GConstructor } from '@/common/types/Constructor';
import { flatToNestedArray } from '@/utils/flat-to-nested-array';
import { FinancialSheet } from '../../common/FinancialSheet';
import type { BudgetVsActualQuery } from './BudgetVsActualQuery';
import {
  IBudgetVsActualAccountAmounts,
  IBudgetVsActualAccountRow,
  IBudgetVsActualCell,
  IBudgetVsActualPeriod,
  IBudgetVsActualStatementRow,
} from './BudgetVsActual.types';
import { BUDGET_VS_ACTUAL_ROW_TYPE } from './constants';
import type { BudgetVsActualRepository } from './BudgetVsActualRepository';

interface StatementAccount {
  id: number;
  name: string;
  accountType: string;
  parentAccountId: number | null;
  children?: StatementAccount[];
}

/**
 * Budget vs actual accounts.
 *
 * Builds the report account rows out of the indexed budget and actual
 * amounts.
 */
export const BudgetVsActualAccounts = <T extends GConstructor<FinancialSheet>>(
  Base: T,
) =>
  class extends Base {
    public repository: BudgetVsActualRepository;
    public query: BudgetVsActualQuery;

    protected getCell: (budget: number, actual: number) => IBudgetVsActualCell;

    protected getAccountPeriodAmount: (
      amounts: Map<string, number>,
      accountId: number,
      period: Pick<IBudgetVsActualPeriod, 'fromDate' | 'toDate'>,
    ) => number;

    protected getTotalOfCells: (
      cells: IBudgetVsActualCell[],
    ) => IBudgetVsActualCell;

    protected getTotalCell: (
      budget: number,
      actual: number,
    ) => IBudgetVsActualCell;

    protected getRolledUpCells: (
      rows: IBudgetVsActualStatementRow[],
      periodCount: number,
      ownCells?: IBudgetVsActualCell[],
    ) => IBudgetVsActualCell[];

    protected getRolledUpTotal: (
      rows: IBudgetVsActualStatementRow[],
      ownTotal?: IBudgetVsActualCell,
    ) => IBudgetVsActualCell;

    /**
     * Retrieves the account report row.
     * @param {ModelObject<Account>} account - The account.
     * @param {IBudgetVsActualPeriod[]} periods - The report periods.
     * @param {Map<string, number>} budgetAmounts - The budgeted amounts.
     * @param {Map<string, number>} actualAmounts - The actual amounts.
     * @returns {IBudgetVsActualAccountRow}
     */
    public getAccountRow = (
      account: ModelObject<Account>,
      periods: IBudgetVsActualPeriod[],
      budgetAmounts: Map<string, number>,
      actualAmounts: Map<string, number>,
      statementAmounts?: IBudgetVsActualAccountAmounts,
    ): IBudgetVsActualAccountRow => {
      const isBalanceSheet =
        this.repository.budget?.budgetType === BudgetType.BalanceSheet;
      const firstPeriod = periods[0];
      let budgetBalance =
        isBalanceSheet && firstPeriod
          ? this.getAccountPeriodAmount(budgetAmounts, account.id, {
              fromDate: this.repository.budget.fromDate,
              toDate: moment(firstPeriod.fromDate)
                .subtract(1, 'day')
                .format('YYYY-MM-DD'),
            })
          : 0;
      let actualBalance = 0;

      const cells = A.mapWithIndex(
        (index: number, period: IBudgetVsActualPeriod) => {
          const budget = this.getAccountPeriodAmount(
            budgetAmounts,
            account.id,
            period,
          );
          budgetBalance = isBalanceSheet ? budgetBalance + budget : budget;

          const statementActual = statementAmounts?.periods[index];
          if (statementActual !== undefined) {
            return this.getCell(budgetBalance, statementActual);
          }
          const actual = this.getAccountPeriodAmount(
            actualAmounts,
            account.id,
            period,
          );
          actualBalance = isBalanceSheet ? actualBalance + actual : actual;
          return this.getCell(budgetBalance, actualBalance);
        },
      )(periods);
      // The raw Balance Sheet total represents the closing balance.
      const totalCells = isBalanceSheet ? cells.slice(-1) : cells;

      return {
        accountId: account.id,
        accountCode: account.code,
        accountName: account.name,
        accountType: account.accountType,
        cells,
        total: statementAmounts
          ? this.getTotalCell(
              sumBy(totalCells, 'budget'),
              statementAmounts.total,
            )
          : this.getTotalOfCells(totalCells),
      };
    };

    /**
     * Retrieves the report account rows.
     * @param {IBudgetVsActualPeriod[]} periods - The report periods.
     * @param {Map<string, number>} budgetAmounts - The budgeted amounts.
     * @param {Map<string, number>} actualAmounts - The actual amounts.
     * @returns {IBudgetVsActualAccountRow[]}
     */
    public getAccountsRows = (
      periods: IBudgetVsActualPeriod[],
      budgetAmounts: Map<string, number>,
      actualAmounts: Map<string, number>,
      statementAmounts?: Map<number, IBudgetVsActualAccountAmounts>,
    ): IBudgetVsActualAccountRow[] => {
      return A.map((account: ModelObject<Account>) =>
        this.getAccountRow(
          account,
          periods,
          budgetAmounts,
          actualAmounts,
          statementAmounts?.get(account.id),
        ),
      )(
        statementAmounts
          ? this.getAccountsForStatement(statementAmounts)
          : this.repository.accounts,
      );
    };

    /** Combines source statement accounts with budgeted accounts in chart order. */
    private getAccountsForStatement = (
      statementAmounts: Map<number, IBudgetVsActualAccountAmounts>,
    ): ModelObject<Account>[] => {
      const chart = this.repository.statementAccounts;
      if (!statementAmounts.size) {
        return chart;
      }
      const budgetedIds = new Set(this.repository.accounts.map(({ id }) => id));
      return chart.filter(
        ({ id }) => statementAmounts.has(id) || budgetedIds.has(id),
      );
    };

    /** Combines the accounts selected by the active filters. */
    public getMatchingAccountIds = (
      statementTransactionAccountIds?: ReadonlySet<number>,
    ): ReadonlySet<number> => {
      const { budgetAccounts, noneTransactions } = this.query.query;
      const actualIds = noneTransactions
        ? (statementTransactionAccountIds ??
          this.repository.actualTransactions.map(({ accountId }) => accountId))
        : [];
      const budgetIds = budgetAccounts ? this.repository.budgetAccountIds : [];

      return new Set([...actualIds, ...budgetIds]);
    };

    /** Collects activity accounts and their same-type ancestors. */
    private getStatementAccountParents = (
      accountIds: Iterable<number>,
      chartById: Map<number, StatementAccount>,
    ): Map<number, number | null> => {
      const parents = new Map<number, number | null>();

      for (const id of accountIds) {
        let account = chartById.get(id);
        while (account && !parents.has(account.id)) {
          const parent = chartById.get(account.parentAccountId);
          const eligibleParent =
            parent?.accountType === account.accountType ? parent : undefined;

          parents.set(account.id, eligibleParent?.id ?? null);
          account = eligibleParent;
        }
      }

      return parents;
    };

    /** Nests the selected accounts under their eligible parents in chart order. */
    private getStatementAccountTree = (
      accountIds: Iterable<number>,
    ): StatementAccount[] => {
      const chart = this.repository.statementAccounts;
      const chartById = new Map(chart.map((account) => [account.id, account]));
      const parents = this.getStatementAccountParents(accountIds, chartById);

      return pipe(
        chart,
        A.filterMap(({ id, name, accountType }) =>
          parents.has(id)
            ? O.some({
                id,
                name,
                accountType,
                parentAccountId: parents.get(id),
              })
            : O.none,
        ),
        (accounts) =>
          flatToNestedArray(accounts, {
            id: 'id',
            parentId: 'parentAccountId',
          }),
      );
    };

    /** Builds an account row and rolls up its direct amounts and child rows. */
    private statementAccountRowMapper =
      (rowsById: Map<number, IBudgetVsActualAccountRow>, periodCount: number) =>
      (account: StatementAccount): IBudgetVsActualStatementRow => {
        const children = A.map(
          this.statementAccountRowMapper(rowsById, periodCount),
        )(account.children ?? []);
        const ownRow = rowsById.get(account.id);
        const ownCells = ownRow?.cells;
        const cells =
          children.length || !ownCells
            ? this.getRolledUpCells(children, periodCount, ownCells)
            : ownCells;

        return {
          id: `account:${account.id}`,
          name: account.name,
          accountId: account.id,
          nodeType: BUDGET_VS_ACTUAL_ROW_TYPE.ACCOUNT,
          cells,
          total: this.getRolledUpTotal(children, ownRow?.total),
          ...(children.length ? { children } : {}),
        };
      };

    /** Returns a function that builds statement rows for the requested account types. */
    public getStatementAccountsByTypes = (
      accountRows: IBudgetVsActualAccountRow[],
      periodCount: number,
    ): ((accountTypes: readonly string[]) => IBudgetVsActualStatementRow[]) => {
      const rowsById = new Map(accountRows.map((row) => [row.accountId, row]));
      const roots = this.getStatementAccountTree(rowsById.keys());
      const mapAccount = this.statementAccountRowMapper(rowsById, periodCount);

      return (accountTypes) =>
        pipe(
          roots,
          A.filter(({ accountType }) => accountTypes.includes(accountType)),
          A.map(mapAccount),
        );
    };
  };
