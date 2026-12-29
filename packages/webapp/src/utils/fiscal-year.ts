import { addYears, endOfDay, subDays } from 'date-fns';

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

export function getFiscalYearPeriod(
  fiscalYear?: string,
  date = new Date(),
): { fromDate: Date; toDate: Date } {
  const startMonth = Math.max(
    0,
    FISCAL_YEAR_MONTHS.indexOf(String(fiscalYear ?? 'january').toLowerCase()),
  );
  const startYear = date.getFullYear() - (date.getMonth() < startMonth ? 1 : 0);
  const fromDate = new Date(startYear, startMonth, 1);
  const toDate = endOfDay(subDays(addYears(fromDate, 1), 1));

  return { fromDate, toDate };
}
