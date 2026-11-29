import * as A from 'fp-ts/Array';
import { sumBy } from 'lodash';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '../../common/FinancialSheet';
import {
  IBudgetVsActualAccountRow,
  IBudgetVsActualCell,
  IBudgetVsActualPeriod,
  IBudgetVsActualTotals,
} from './BudgetVsActual.types';

/**
 * Budget vs actual totals.
 *
 * Computes the totals column of each period and the report grand total.
 */
export const BudgetVsActualTotals = <T extends GConstructor<FinancialSheet>>(
  Base: T,
) =>
  class extends Base {
    protected getTotalCell: (
      budget: number,
      actual: number,
    ) => IBudgetVsActualCell;

    /**
     * Retrieves the total cell of the given period index.
     * @param {IBudgetVsActualAccountRow[]} accounts - The report accounts.
     * @param {number} index - The period index.
     * @returns {IBudgetVsActualCell}
     */
    public getPeriodTotal = (
      accounts: IBudgetVsActualAccountRow[],
      index: number,
    ): IBudgetVsActualCell => {
      const budget = sumBy(accounts, (row) => row.cells[index]?.budget ?? 0);
      const actual = sumBy(accounts, (row) => row.cells[index]?.actual ?? 0);

      return this.getTotalCell(budget, actual);
    };

    /**
     * Retrieves the totals cells of the given periods.
     * @param {IBudgetVsActualAccountRow[]} accounts - The report accounts.
     * @param {IBudgetVsActualPeriod[]} periods - The report periods.
     * @returns {IBudgetVsActualCell[]}
     */
    public getPeriodsTotals = (
      accounts: IBudgetVsActualAccountRow[],
      periods: IBudgetVsActualPeriod[],
    ): IBudgetVsActualCell[] => {
      return A.mapWithIndex((index: number) =>
        this.getPeriodTotal(accounts, index),
      )(periods);
    };

    /**
     * Retrieves the report grand total cell.
     * @param {IBudgetVsActualAccountRow[]} accounts - The report accounts.
     * @returns {IBudgetVsActualCell}
     */
    public getGrandTotal = (
      accounts: IBudgetVsActualAccountRow[],
    ): IBudgetVsActualCell => {
      return this.getTotalCell(
        sumBy(accounts, (row) => row.total.budget),
        sumBy(accounts, (row) => row.total.actual),
      );
    };

    /**
     * Retrieves the report totals.
     * @param {IBudgetVsActualAccountRow[]} accounts - The report accounts.
     * @param {IBudgetVsActualPeriod[]} periods - The report periods.
     * @returns {IBudgetVsActualTotals}
     */
    public getTotals = (
      accounts: IBudgetVsActualAccountRow[],
      periods: IBudgetVsActualPeriod[],
    ): IBudgetVsActualTotals => {
      return {
        periods: this.getPeriodsTotals(accounts, periods),
        total: this.getGrandTotal(accounts),
      };
    };
  };
