import moment from 'moment';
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
  const { formatMonth, formatTooltipMonth } = useMemo(
    () => ({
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
  const periodLabel = `${moment(start).format('MMM D, YYYY')} – ${moment(end).format('MMM D, YYYY')}`;
  const { formatAmount, formatCompactAmount } =
    useDashboardChartCurrencyFormatters(activity?.currencyCode, currentLocale);

  const series = useMemo<IncomeExpensesWidgetSeriesItem[]>(
    () => [
      {
        key: 'income',
        label: intl.get('income'),
        color: 'var(--homepage-chart-line)',
      },
      {
        key: 'expenses',
        label: intl.get('expenses'),
        color: 'var(--expenses-line)',
      },
    ],
    [],
  );
  if (!activity && result?.isPending) {
    return (
      <IncomeExpensesWidgetCardSkeleton
        label={intl.get('homepage.income_expenses.loading')}
        title={intl.get('homepage.income_expenses.title')}
        subtitle={periodLabel}
        series={series}
      />
    );
  }

  return (
    <IncomeExpensesWidgetCardView
      title={intl.get('homepage.income_expenses.title')}
      subtitle={activity ? periodLabel : undefined}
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
