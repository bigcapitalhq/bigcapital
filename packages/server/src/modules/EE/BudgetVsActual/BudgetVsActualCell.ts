import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '@/modules/FinancialStatements/common/FinancialSheet';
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
    private getDifferencePercentage(
      budget: number,
      difference: number,
      format: (ratio: number) => string,
    ) {
      if (budget === 0) {
        return {
          differencePercentage: null,
          formattedDifferencePercentage: '',
        };
      }
      const differencePercentage = difference / budget;
      return {
        differencePercentage,
        formattedDifferencePercentage: format(differencePercentage),
      };
    }

    /**
     * Retrieves the report cell of the given budgeted and actual amounts.
     * @param {number} budget - Budgeted amount.
     * @param {number} actual - Actual amount.
     * @returns {IBudgetVsActualCell}
     */
    public getCell = (budget: number, actual: number): IBudgetVsActualCell => {
      const difference = actual - budget;
      const differenceFormat =
        budget !== 0 && actual !== 0 ? { excerptZero: false } : undefined;

      return {
        budget,
        formattedBudget: this.formatNumber(budget),

        actual,
        formattedActual: this.formatNumber(actual),

        difference,
        formattedDifference: this.formatNumber(difference, differenceFormat),

        ...this.getDifferencePercentage(budget, difference, (ratio) =>
          this.formatPercentage(ratio, differenceFormat),
        ),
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

      return {
        budget,
        formattedBudget: this.formatTotalNumber(budget),

        actual,
        formattedActual: this.formatTotalNumber(actual),

        difference,
        formattedDifference: this.formatTotalNumber(difference),

        ...this.getDifferencePercentage(
          budget,
          difference,
          this.formatTotalPercentage,
        ),
      };
    };
  };
