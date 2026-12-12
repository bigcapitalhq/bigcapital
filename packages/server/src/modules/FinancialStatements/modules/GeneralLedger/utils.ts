import * as moment from 'moment';

export enum ROW_TYPE {
  ACCOUNT = 'ACCOUNT',
  OPENING_BALANCE = 'OPENING_BALANCE',
  TRANSACTION = 'TRANSACTION',
  CLOSING_BALANCE = 'CLOSING_BALANCE',
}

const FISCAL_YEAR_MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

/**
 * Retrieves the first day (YYYY-MM-DD) of the fiscal year that contains the
 * given date. `fiscalYear` is the organization's fiscal year start month
 * ('january' ... 'december'); anything else means January.
 */
export const getFiscalYearStartDate = (
  date: moment.MomentInput,
  fiscalYear?: string | null,
): string => {
  const startMonth = Math.max(
    FISCAL_YEAR_MONTHS.indexOf((fiscalYear || '').toLowerCase()),
    0,
  );
  const day = moment(date);
  const year = day.month() >= startMonth ? day.year() : day.year() - 1;

  return moment({ year, month: startMonth, day: 1 }).format('YYYY-MM-DD');
};
