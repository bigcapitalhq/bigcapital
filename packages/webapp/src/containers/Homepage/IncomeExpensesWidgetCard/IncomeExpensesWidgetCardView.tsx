import {
  DashboardMoney,
  HiddenDashboardChart,
} from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import {
  IncomeExpensesChart,
  incomeExpensesChartHeight,
} from './IncomeExpensesChart';
import styles from './IncomeExpensesWidgetCard.module.css';
import type { DashboardAmountFormatter } from '../dashboardFormat';
import type { DashboardIncomeAndExpensesResponse } from '@bigcapital/sdk-ts';

export interface IncomeExpensesWidgetSeriesItem {
  key: 'income' | 'expenses';
  label: string;
  color: string;
}

export interface IncomeExpensesWidgetCardViewProps {
  title: string;
  subtitle?: string;
  activity?: DashboardIncomeAndExpensesResponse;
  statusLabel?: string;
  series: readonly IncomeExpensesWidgetSeriesItem[];
  showSensitiveData: boolean;
  chartLabel: string;
  formatMonth: (date: number) => string;
  formatTooltipMonth: (date: number) => string;
  formatAmount: DashboardAmountFormatter;
  formatCompactAmount: DashboardAmountFormatter;
}

/**
 * Pure income and expenses widget card: renders the given activity state
 * without fetching data or depending on query state.
 */
export function IncomeExpensesWidgetCardView({
  title,
  subtitle,
  activity,
  statusLabel,
  series,
  showSensitiveData,
  chartLabel,
  formatMonth,
  formatTooltipMonth,
  formatAmount,
  formatCompactAmount,
}: IncomeExpensesWidgetCardViewProps) {
  return (
    <DashboardWidgetCard
      className={styles.card}
      title={title}
      subtitle={subtitle}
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
              ariaLabel={chartLabel}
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
          {statusLabel}
        </p>
      )}
    </DashboardWidgetCard>
  );
}
