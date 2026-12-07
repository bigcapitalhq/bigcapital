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
      { label: 'today', dateRange: [today, today] },
      {
        label: 'homepage.date_range.yesterday',
        dateRange: [yesterday, yesterday],
      },
      {
        label: 'homepage.date_range.fiscal_year',
        dateRange: [currentYear.fromDate, currentYear.toDate],
      },
      {
        label: 'homepage.date_range.previous_fiscal_year',
        dateRange: [previousYear.fromDate, previousYear.toDate],
      },
      {
        label: 'homepage.date_range.past_week',
        dateRange: [subDays(today, 6), today],
      },
      { label: 'homepage.date_range.past_month', dateRange: pastMonths(1) },
      {
        label: 'homepage.date_range.past_three_months',
        dateRange: pastMonths(3),
      },
      {
        label: 'homepage.date_range.past_six_months',
        dateRange: pastMonths(6),
      },
      { label: 'homepage.date_range.past_year', dateRange: pastMonths(12) },
      {
        label: 'homepage.date_range.past_two_years',
        dateRange: pastMonths(24),
      },
    ],
  };
}
