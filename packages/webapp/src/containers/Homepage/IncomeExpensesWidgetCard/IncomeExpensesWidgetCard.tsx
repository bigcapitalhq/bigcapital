import { useMemo } from 'react';
import intl from 'react-intl-universal';
import {
  DashboardMoney,
  HiddenDashboardChart,
} from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import {
  useHomepageDateRange,
  useHomepageVisibility,
} from '../HomepageProvider';
import { useDashboardIncomeAndExpenses } from '../queries/useDashboardIncomeAndExpenses';
import { useDashboardChartCurrencyFormatters } from '../useDashboardChartCurrencyFormatters';
import {
  IncomeExpensesChart,
  incomeExpensesChartHeight,
} from './IncomeExpensesChart';
import styles from './IncomeExpensesWidgetCard.module.css';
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
  const series = useMemo(
    () =>
      [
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
      ] as const,
    [incomeLabel, expensesLabel],
  );

  return (
    <DashboardWidgetCard
      className={styles.card}
      title={intl.get('homepage.income_expenses.title')}
      subtitle={activity ? periodDate.formatRange(start, end) : undefined}
    >
      {activity ? (
        <>
          <dl className={styles.totals}>
            {series.map(({ key, label, color }) => (
              <div key={key} className={styles.total}>
                <dt className={styles.seriesLabel}>
                  <span
                    aria-hidden="true"
                    className={styles.swatch}
                    style={{ borderColor: color }}
                  />
                  {label}
                </dt>
                <dd>
                  <DashboardMoney
                    amount={activity[key]}
                    format={formatAmount}
                    visible={showSensitiveData}
                  />
                </dd>
              </div>
            ))}
          </dl>
          {showSensitiveData ? (
            <IncomeExpensesChart
              ariaLabel={intl.get('homepage.income_expenses.chart_label')}
              history={activity.history}
              series={series}
              formatMonth={formatMonth}
              formatTooltipMonth={formatTooltipMonth}
              formatAmount={formatAmount}
              formatCompactAmount={formatCompactAmount}
            />
          ) : (
            <HiddenDashboardChart height={incomeExpensesChartHeight} />
          )}
        </>
      ) : (
        <p className={styles.status} role="status">
          {result?.isPending
            ? intl.get('homepage.income_expenses.loading')
            : intl.get('homepage.income_expenses.unavailable')}
        </p>
      )}
    </DashboardWidgetCard>
  );
}
