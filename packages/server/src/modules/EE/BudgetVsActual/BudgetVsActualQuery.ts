import { INumberFormatQuery } from '@/modules/FinancialStatements/types/Report.types';
import {
  BudgetVsActualDisplayColumnsBy,
  IBudgetVsActualQuery,
} from './BudgetVsActual.types';
import { mergeQueryWithDefaults } from './utils';

/**
 * Budget vs actual report query.
 *
 * Normalizes the report query against the report defaults and exposes the
 * column toggles through small predicates, keeping the column/presentation
 * decisions out of the report and table builders.
 */
export class BudgetVsActualQuery {
  /**
   * The normalized report query.
   */
  public readonly query: IBudgetVsActualQuery;

  /**
   * Constructor method.
   * @param {IBudgetVsActualQuery} query - The report query.
   */
  constructor(query: IBudgetVsActualQuery) {
    this.query = mergeQueryWithDefaults(query);
  }

  /**
   * Retrieves the report from date.
   * @returns {Date | string}
   */
  get fromDate(): Date | string {
    return this.query.fromDate;
  }

  /**
   * Retrieves the report to date.
   * @returns {Date | string}
   */
  get toDate(): Date | string {
    return this.query.toDate;
  }

  /**
   * Retrieves the report display columns type.
   * @returns {BudgetVsActualDisplayColumnsBy}
   */
  get displayColumnsBy(): BudgetVsActualDisplayColumnsBy {
    return this.query.displayColumnsBy;
  }

  /**
   * Retrieves the report number format.
   * @returns {INumberFormatQuery}
   */
  get numberFormat(): INumberFormatQuery {
    return this.query.numberFormat;
  }

  /**
   * Indicates whether the filter restricts accounts by budget membership or activity.
   */
  public hasAccountFilter = (): boolean =>
    Boolean(this.query.budgetAccounts || this.query.noneTransactions);

  /**
   * Determines whether the difference column is active.
   * @returns {boolean}
   */
  public isDifferenceActive = (): boolean => {
    return this.query.showDifference;
  };

  /**
   * Determines whether the difference percentage column is active.
   * @returns {boolean}
   */
  public isDifferencePercentageActive = (): boolean => {
    return this.query.showDifferencePercentage;
  };
}
