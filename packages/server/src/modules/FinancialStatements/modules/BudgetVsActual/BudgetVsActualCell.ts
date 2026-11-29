import { sumBy } from 'lodash';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '../../common/FinancialSheet';
import { IBudgetVsActualCell } from './BudgetVsActual.types';

/**
 * Budget vs actual cells.
 *
 * Computes and formats the report cells. The difference is the actual amount
 * minus the budgeted amount, and the difference percentage is the difference
 * over the budgeted amount.
 */
export const BudgetVsActualCell = <T extends GConstructor<FinancialSheet>>(
  Base: T,
) =>
  class extends Base {
    /**
     * Retrieves the report cell of the given budgeted and actual amounts.
     * @param {number} budget - Budgeted amount.
     * @param {number} actual - Actual amount.
     * @returns {IBudgetVsActualCell}
     */
    public getCell = (budget: number, actual: number): IBudgetVsActualCell => {
      const difference = actual - budget;
      const differencePercentage = budget !== 0 ? difference / budget : 0;

      return {
        budget,
        formattedBudget: this.formatNumber(budget),

        actual,
        formattedActual: this.formatNumber(actual),

        difference,
        formattedDifference: this.formatNumber(difference),

        differencePercentage,
        formattedDifferencePercentage:
          this.formatPercentage(differencePercentage),
      };
    };

    /**
     * Retrieves the report total cell of the given budgeted and actual amounts.
     * @param {number} budget - Budgeted amount.
     * @param {number} actual - Actual amount.
     * @returns {IBudgetVsActualCell}
     */
    public getTotalCell = (
      budget: number,
      actual: number,
    ): IBudgetVsActualCell => {
      const difference = actual - budget;
      const differencePercentage = budget !== 0 ? difference / budget : 0;

      return {
        budget,
        formattedBudget: this.formatTotalNumber(budget),

        actual,
        formattedActual: this.formatTotalNumber(actual),

        difference,
        formattedDifference: this.formatTotalNumber(difference),

        differencePercentage,
        formattedDifferencePercentage:
          this.formatTotalPercentage(differencePercentage),
      };
    };

    /**
     * Retrieves the total cell of the given cells.
     * @param {IBudgetVsActualCell[]} cells
     * @returns {IBudgetVsActualCell}
     */
    public getTotalOfCells = (
      cells: IBudgetVsActualCell[],
    ): IBudgetVsActualCell => {
      return this.getTotalCell(sumBy(cells, 'budget'), sumBy(cells, 'actual'));
    };
  };
