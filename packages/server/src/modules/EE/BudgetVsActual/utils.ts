import { BadRequestException } from '@nestjs/common';
import * as moment from 'moment';
import { merge } from 'lodash';
import { INumberFormatQuery } from '@/modules/FinancialStatements/types/Report.types';
import {
  BudgetVsActualDisplayColumnsBy,
  IBudgetVsActualQuery,
} from './BudgetVsActual.types';

/**
 * Default number format settings of the report.
 * @returns {INumberFormatQuery}
 */
export const getDefaultNumberFormat = (): INumberFormatQuery => ({
  divideOn1000: false,
  negativeFormat: 'mines',
  showZero: false,
  formatMoney: 'total',
  precision: 2,
});

/**
 * Default budget vs actual query.
 * @returns {Partial<IBudgetVsActualQuery>}
 */
export const getDefaultBudgetVsActualQuery = () => ({
  displayColumnsBy: 'month' as BudgetVsActualDisplayColumnsBy,
  numberFormat: getDefaultNumberFormat(),
  branchesIds: [],
  budgetAccounts: false,
  noneTransactions: false,
  showDifference: false,
  showDifferencePercentage: false,
});

/**
 * Merges the given query with the default query.
 * @param {IBudgetVsActualQuery} query
 * @returns {IBudgetVsActualQuery}
 */
export const mergeQueryWithDefaults = (
  query: IBudgetVsActualQuery,
): IBudgetVsActualQuery => {
  return merge(getDefaultBudgetVsActualQuery(), query);
};

type ReportDateRange = Pick<IBudgetVsActualQuery, 'fromDate' | 'toDate'>;

/**
 * Resolves optional report dates against the saved budget's inclusive bounds.
 */
export function resolveBudgetVsActualDateRange(
  query: Partial<ReportDateRange>,
  budget: ReportDateRange,
): { fromDate: string; toDate: string } {
  const budgetFromDate = moment(budget.fromDate);
  const budgetToDate = moment(budget.toDate);
  const fromDate = query.fromDate ? moment(query.fromDate) : budgetFromDate;
  const toDate = query.toDate ? moment(query.toDate) : budgetToDate;

  if (!fromDate.isValid() || !toDate.isValid()) {
    throw new BadRequestException('Report dates must be valid dates.');
  }
  if (fromDate.isAfter(toDate, 'day')) {
    throw new BadRequestException(
      'Report start date must be on or before the end date.',
    );
  }
  if (
    fromDate.isBefore(budgetFromDate, 'day') ||
    toDate.isAfter(budgetToDate, 'day')
  ) {
    throw new BadRequestException(
      'Report dates must be within the selected budget’s date range.',
    );
  }

  return {
    fromDate: fromDate.format('YYYY-MM-DD'),
    toDate: toDate.format('YYYY-MM-DD'),
  };
}

/**
 * Retrieves the period key of the given date based on the display columns type.
 * @param {moment.MomentInput} date
 * @param {BudgetVsActualDisplayColumnsBy} displayColumnsBy
 * @returns {string}
 */
export const getPeriodKey = (
  date: moment.MomentInput,
  displayColumnsBy: BudgetVsActualDisplayColumnsBy,
): string => {
  const momentDate = moment(date);

  switch (displayColumnsBy) {
    case 'year':
      return momentDate.format('YYYY');
    case 'quarter':
      return `${momentDate.format('YYYY')}-Q${momentDate.quarter()}`;
    case 'month':
    default:
      return momentDate.format('YYYY-MM');
  }
};

/**
 * Retrieves the period formatted label of the given date.
 * @param {moment.MomentInput} date
 * @param {BudgetVsActualDisplayColumnsBy} displayColumnsBy
 * @returns {string}
 */
export const getPeriodLabel = (
  date: moment.MomentInput,
  displayColumnsBy: BudgetVsActualDisplayColumnsBy,
): string => {
  const momentDate = moment(date);

  switch (displayColumnsBy) {
    case 'year':
      return momentDate.format('YYYY');
    case 'quarter':
      return `Q${momentDate.quarter()} ${momentDate.format('YYYY')}`;
    case 'month':
    default:
      return momentDate.format('MMM YYYY');
  }
};

/**
 * Retrieves the months keys (YYYY-MM) of the given date range.
 * @param {moment.MomentInput} fromDate
 * @param {moment.MomentInput} toDate
 * @returns {string[]}
 */
export const getMonthsKeys = (
  fromDate: moment.MomentInput,
  toDate: moment.MomentInput,
): string[] => {
  const months: string[] = [];
  const cursor = moment(fromDate).startOf('month');
  const lastDate = moment(toDate).endOf('month');

  while (cursor.isSameOrBefore(lastDate, 'month')) {
    months.push(cursor.format('YYYY-MM'));
    cursor.add(1, 'month');
  }
  return months;
};
