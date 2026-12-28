import * as A from 'fp-ts/Array';
import { sumBy } from 'lodash';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '@/modules/FinancialStatements/common/FinancialSheet';
import {
  IBudgetVsActualAccountRow,
  IBudgetVsActualCell,
  IBudgetVsActualPeriod,
  IBudgetVsActualTotals,
} from './BudgetVsActual.types';

type PeriodAmounts = Pick<IBudgetVsActualCell, 'budget' | 'actual'>;
type PeriodRow = { cells: IBudgetVsActualCell[] };

/**
 * Budget vs actual totals.
 *
 * Computes the totals column of each period and the report grand total.
 */
export const BudgetVsActualTotals = <T extends GConstructor<FinancialSheet>>(
  Base: T,
) =>
  class extends Base {
    protected getCell: (budget: number, actual: number) => IBudgetVsActualCell;

    protected getTotalCell: (
      budget: number,
      actual: number,
    ) => IBudgetVsActualCell;

    /**
     * Sums one period's Budget and Actual values, starting with any direct parent amounts.
     */
    private sumPeriodAmounts = (
      rows: PeriodRow[],
      index: number,
      ownAmounts?: PeriodAmounts,
    ): PeriodAmounts =>
      A.reduce<PeriodRow, PeriodAmounts>(
        { budget: ownAmounts?.budget ?? 0, actual: ownAmounts?.actual ?? 0 },
        ({ budget, actual }, { cells }) => ({
          budget: budget + (cells[index]?.budget ?? 0),
          actual: actual + (cells[index]?.actual ?? 0),
        }),
      )(rows);

    /**
     * Builds period subtotals and recalculates variance from the combined amounts.
     */
    public getRolledUpCells = (
      rows: PeriodRow[],
      periodCount: number,
      ownCells: IBudgetVsActualCell[] = [],
    ): IBudgetVsActualCell[] =>
      A.makeBy(periodCount, (index) => {
        const { budget, actual } = this.sumPeriodAmounts(
          rows,
          index,
          ownCells[index],
        );
        return this.getCell(budget, actual);
      });

    /**
     * Formats the report-wide Budget and Actual totals for one period.
     * @param {IBudgetVsActualAccountRow[]} accounts - The report accounts.
     * @param {number} index - The period index.
     * @returns {IBudgetVsActualCell}
     */
    public getPeriodTotal = (
      accounts: IBudgetVsActualAccountRow[],
      index: number,
    ): IBudgetVsActualCell => {
      const { budget, actual } = this.sumPeriodAmounts(accounts, index);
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
     * Rolls up report totals using closing balances where the source provides them.
     */
    public getRolledUpTotal = (
      rows: { total: IBudgetVsActualCell }[],
      ownTotal?: PeriodAmounts,
    ): IBudgetVsActualCell => {
      return this.getTotalCell(
        sumBy(rows, 'total.budget') + (ownTotal?.budget ?? 0),
        sumBy(rows, 'total.actual') + (ownTotal?.actual ?? 0),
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
        total: this.getRolledUpTotal(accounts),
      };
    };
  };
