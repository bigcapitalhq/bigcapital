import { DatePickerUtils, type DateRangeShortcut } from '@blueprintjs/datetime';
import { max, startOfToday, subDays, subYears } from 'date-fns';
import { getFiscalYearPeriod } from '@/utils/fiscal-year';

export function getDateRangePickerOptions(fiscalYear?: string): {
  maxDate: Date;
  shortcuts: DateRangeShortcut[];
} {
  const today = startOfToday();
  const yesterday = subDays(today, 1);
  const currentYear = getFiscalYearPeriod(fiscalYear, today);
  const previousYear = getFiscalYearPeriod(fiscalYear, subYears(today, 1));

  // Match Blueprint's inclusive shortcuts, including month-end rollover.
  const pastMonths = (months: number): [Date, Date] => [
    new Date(
      today.getFullYear(),
      today.getMonth() - months,
      today.getDate() + 1,
    ),
    today,
  ];

  return {
    maxDate: max([DatePickerUtils.getDefaultMaxDate(), currentYear.toDate]),
    shortcuts: [
      { label: 'Today', dateRange: [today, today] },
      { label: 'Yesterday', dateRange: [yesterday, yesterday] },
      {
        label: 'Fiscal year',
        dateRange: [currentYear.fromDate, currentYear.toDate],
      },
      {
        label: 'Previous Fiscal year',
        dateRange: [previousYear.fromDate, previousYear.toDate],
      },
      { label: 'Past week', dateRange: [subDays(today, 6), today] },
      { label: 'Past month', dateRange: pastMonths(1) },
      { label: 'Past 3 months', dateRange: pastMonths(3) },
      { label: 'Past 6 months', dateRange: pastMonths(6) },
      { label: 'Past year', dateRange: pastMonths(12) },
      { label: 'Past 2 years', dateRange: pastMonths(24) },
    ],
  };
}
