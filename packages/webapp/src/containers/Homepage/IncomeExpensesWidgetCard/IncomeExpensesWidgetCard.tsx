import { useMemo } from 'react';
import intl from 'react-intl-universal';
import {
  useHomepageDateRange,
  useHomepageVisibility,
} from '../HomepageProvider';
import { useDashboardIncomeAndExpenses } from '../queries/useDashboardIncomeAndExpenses';
import { useDashboardChartCurrencyFormatters } from '../useDashboardChartCurrencyFormatters';
import { IncomeExpensesWidgetCardSkeleton } from './IncomeExpensesWidgetCardSkeleton';
import { IncomeExpensesWidgetCardView } from './IncomeExpensesWidgetCardView';
import type { IncomeExpensesWidgetSeriesItem } from './IncomeExpensesWidgetCardView';
import { useAppIntlContext } from '@/components/AppIntlProvider';

export function IncomeExpensesWidgetCard() {
  const { dateRange } = useHomepageDateRange();
  const { showSensitiveData } = useHomepageVisibility();
  const [start, end] = dateRange;
  const result = useDashboardIncomeAndExpenses(start, end);
  const activity = result?.data;
  const { currentLocale } = useAppIntlContext();
  const { periodDate, formatMonth, formatTooltipMonth } = useMemo(
    () => ({
      periodDate: new Intl.DateTimeFormat(currentLocale, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      formatMonth: new Intl.DateTimeFormat(currentLocale, {
        month: 'short',
        timeZone: 'UTC',
      }).format,
      formatTooltipMonth: new Intl.DateTimeFormat(currentLocale, {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }).format,
    }),
    [currentLocale],
  );
  const { formatAmount, formatCompactAmount } =
    useDashboardChartCurrencyFormatters(activity?.currencyCode, currentLocale);
  const incomeLabel = intl.get('income');
  const expensesLabel = intl.get('expenses');
  const series = useMemo<IncomeExpensesWidgetSeriesItem[]>(
    () => [
      {
        key: 'income',
        label: incomeLabel,
        color: 'var(--homepage-chart-line)',
      },
      {
        key: 'expenses',
        label: expensesLabel,
        color: 'var(--expenses-line)',
      },
    ],
    [incomeLabel, expensesLabel],
  );
  const title = intl.get('homepage.income_expenses.title');

  if (!activity && result?.isPending) {
    return (
      <IncomeExpensesWidgetCardSkeleton
        label={intl.get('homepage.income_expenses.loading')}
        title={title}
        subtitle={periodDate.formatRange(start, end)}
        series={series}
      />
    );
  }

  return (
    <IncomeExpensesWidgetCardView
      title={title}
      subtitle={activity ? periodDate.formatRange(start, end) : undefined}
      activity={activity}
      statusLabel={
        activity
          ? undefined
          : intl.get(
              result?.isPending
                ? 'homepage.income_expenses.loading'
                : 'homepage.income_expenses.unavailable',
            )
      }
      series={series}
      showSensitiveData={showSensitiveData}
      chartLabel={intl.get('homepage.income_expenses.chart_label')}
      formatMonth={formatMonth}
      formatTooltipMonth={formatTooltipMonth}
      formatAmount={formatAmount}
      formatCompactAmount={formatCompactAmount}
    />
  );
}
