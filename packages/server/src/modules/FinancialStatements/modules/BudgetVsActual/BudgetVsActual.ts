import { flow } from 'fp-ts/function';
import { I18nService } from 'nestjs-i18n';
import { BudgetType } from '@/modules/Budgets/types/Budgets.types';
import { FinancialSheet } from '../../common/FinancialSheet';
import { BudgetVsActualAccounts } from './BudgetVsActualAccounts';
import { BudgetVsActualAmounts } from './BudgetVsActualAmounts';
import { BudgetVsActualBase } from './BudgetVsActualBase';
import { BudgetVsActualCell } from './BudgetVsActualCell';
import { BudgetVsActualDatePeriods } from './BudgetVsActualDatePeriods';
import { BudgetVsActualQuery } from './BudgetVsActualQuery';
import type { BudgetVsActualRepository } from './BudgetVsActualRepository';
import { BudgetVsActualStatementRows } from './BudgetVsActualStatementRows';
import { BudgetVsActualTotals } from './BudgetVsActualTotals';
import {
  IBudgetVsActualActualNode,
  IBudgetVsActualQuery,
  IBudgetVsActualReportData,
  IBudgetVsActualSourceStatement,
} from './BudgetVsActual.types';

const accumulateActualPeriods = (
  node: IBudgetVsActualActualNode,
): IBudgetVsActualActualNode => {
  let amount = 0;
  return {
    ...node,
    horizontalTotals: node.horizontalTotals?.map(({ total }) => {
      amount += total.amount;
      return { total: { amount } };
    }),
    children: node.children?.map(accumulateActualPeriods),
  };
};

export class BudgetVsActual extends BudgetVsActualBase(
  flow(
    BudgetVsActualDatePeriods,
    BudgetVsActualAmounts,
    BudgetVsActualCell,
    BudgetVsActualAccounts,
    BudgetVsActualTotals,
    BudgetVsActualStatementRows,
  )(FinancialSheet),
) {
  /**
   * Constructor method.
   * @param {BudgetVsActualRepository} repository - The report repository.
   * @param {IBudgetVsActualQuery} query - The report query.
   * @param {I18nService} i18n - The i18n service.
   * @param {object} meta - The report meta.
   */
  constructor(
    repository: BudgetVsActualRepository,
    query: IBudgetVsActualQuery,
    i18n: I18nService,
    meta: { baseCurrency: string; dateFormat: string },
  ) {
    super();

    this.repository = repository;
    this.query = new BudgetVsActualQuery(query);
    this.i18n = i18n;

    this.baseCurrency = meta.baseCurrency;
    this.dateFormat = meta.dateFormat;
    this.numberFormat = this.query.numberFormat;
  }

  /**
   * Builds the report periods, account amounts, totals, and statement rows.
   * @returns {IBudgetVsActualReportData}
   */
  public reportData = (
    source?: IBudgetVsActualSourceStatement,
  ): IBudgetVsActualReportData => {
    const periods = this.getPeriods();
    const budgetAmounts = this.getBudgetAmountsByAccountPeriod();
    const actualAmounts = this.getActualAmountsByAccountPeriod();
    // Balance Sheet periods already include their opening balances.
    const actualRows =
      this.repository.budget?.budgetType === BudgetType.ProfitAndLoss
        ? source?.rows.map(accumulateActualPeriods)
        : source?.rows;
    const statementAmounts =
      actualRows && this.getStatementAccountAmounts(actualRows);

    const accounts = this.getAccountsRows(
      periods,
      budgetAmounts,
      actualAmounts,
      statementAmounts,
    );
    const rows = this.getStatementRows(accounts, periods.length, actualRows);

    return this.filterReportData(
      {
        periods,
        accounts,
        totals: this.getTotals(accounts, periods),
        ...(rows && { rows }),
      },
      source?.transactionAccountIds,
    );
  };

  /** Hides accounts after their amounts have been included in the report totals. */
  private filterReportData = (
    data: IBudgetVsActualReportData,
    transactionAccountIds?: ReadonlySet<number>,
  ): IBudgetVsActualReportData => {
    if (!this.query.hasAccountFilter()) {
      return data;
    }
    const matchingIds = this.getMatchingAccountIds(transactionAccountIds);

    return {
      ...data,
      accounts: data.accounts.filter(({ accountId }) =>
        matchingIds.has(accountId),
      ),
      ...(data.rows && {
        rows: this.filterStatementRows(matchingIds)(data.rows),
      }),
    };
  };
}
