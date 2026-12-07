import { useMemo } from 'react';
import intl from 'react-intl-universal';
import {
  createCompactCurrencyFormatter,
  formatDashboardAmount,
  type DashboardAmountFormatter,
} from '../dashboardFormat';
import {
  DashboardMoney,
  HiddenDashboardChart,
} from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import { useHomepageContext } from '../HomepageProvider';
import { useDashboardIncomeAndExpenses } from '../queries/useDashboardIncomeAndExpenses';
import {
  IncomeExpensesChart,
  incomeExpensesChartHeight,
} from './IncomeExpensesChart';
import styles from './IncomeExpensesWidgetCard.module.css';
import { useAppIntlContext } from '@/components/AppIntlProvider';

export function IncomeExpensesWidgetCard() {
  const { dateRange, showSensitiveData } = useHomepageContext();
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
  const formatAmount: DashboardAmountFormatter = (amount) =>
    formatDashboardAmount(amount, activity?.currencyCode);
  const series = [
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
  ] as const;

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
              formatCompactAmount={createCompactCurrencyFormatter(
                activity.currencyCode,
                currentLocale,
              )}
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
