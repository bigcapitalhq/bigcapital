import { flow } from 'fp-ts/function';
import { I18nService } from 'nestjs-i18n';
import { FinancialSheet } from '../../common/FinancialSheet';
import { BudgetVsActualAccounts } from './BudgetVsActualAccounts';
import { BudgetVsActualAmounts } from './BudgetVsActualAmounts';
import { BudgetVsActualBase } from './BudgetVsActualBase';
import { BudgetVsActualCell } from './BudgetVsActualCell';
import { BudgetVsActualDatePeriods } from './BudgetVsActualDatePeriods';
import { BudgetVsActualQuery } from './BudgetVsActualQuery';
import type { BudgetVsActualRepository } from './BudgetVsActualRepository';
import { BudgetVsActualTotals } from './BudgetVsActualTotals';
import {
  IBudgetVsActualQuery,
  IBudgetVsActualReportData,
} from './BudgetVsActual.types';

export class BudgetVsActual extends BudgetVsActualBase(
  flow(
    BudgetVsActualDatePeriods,
    BudgetVsActualAmounts,
    BudgetVsActualCell,
    BudgetVsActualAccounts,
    BudgetVsActualTotals,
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
   * Retrieves the report data.
   * @returns {IBudgetVsActualReportData}
   */
  public reportData = (): IBudgetVsActualReportData => {
    const periods = this.getPeriods();
    const budgetAmounts = this.getBudgetAmountsByAccountPeriod();
    const actualAmounts = this.getActualAmountsByAccountPeriod();

    const accounts = this.getAccountsRows(
      periods,
      budgetAmounts,
      actualAmounts,
    );

    return {
      periods,
      accounts,
      totals: this.getTotals(accounts, periods),
    };
  };
}
