import { flow } from 'fp-ts/function';
import * as A from 'fp-ts/Array';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '@/modules/FinancialStatements/common/FinancialSheet';
import { FinancialDatePeriods } from '@/modules/FinancialStatements/common/FinancialDatePeriods';
import { IDateRange } from '@/modules/FinancialStatements/types/Report.types';
import { BudgetVsActualQuery } from './BudgetVsActualQuery';
import { IBudgetVsActualPeriod } from './BudgetVsActual.types';
import { getPeriodKey, getPeriodLabel } from './utils';

/**
 * Budget vs actual date periods.
 *
 * Builds the report columns periods from the report date range and the
 * display columns type.
 */
export const BudgetVsActualDatePeriods = <
  T extends GConstructor<FinancialSheet>,
>(
  Base: T,
) =>
  class extends flow(FinancialDatePeriods)(Base) {
    public query: BudgetVsActualQuery;

    /**
     * Retrieves the report date periods.
     * @returns {IBudgetVsActualPeriod[]}
     */
    public getPeriods = (): IBudgetVsActualPeriod[] => {
      const dateRanges = this.getDateRanges(
        this.query.fromDate,
        this.query.toDate,
        this.query.displayColumnsBy,
      ) as IDateRange[];
      return A.map((dateRange: IDateRange) => ({
        key: getPeriodKey(dateRange.fromDate, this.query.displayColumnsBy),
        label: getPeriodLabel(dateRange.fromDate, this.query.displayColumnsBy),
        fromDate: dateRange.fromDate,
        toDate: dateRange.toDate,
      }))(dateRanges);
    };
  };
