import {
  DashboardMoney,
  HiddenDashboardChart,
} from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import { NetProfitChart, netProfitChartHeight } from './NetProfitChart';
import styles from './NetProfitWidgetCard.module.css';
import type { DashboardAmountFormatter } from '../dashboardFormat';
import type { DashboardDateRange } from '../dashboardTypes';
import type { DashboardNetProfitResponse } from '@bigcapital/sdk-ts';

export interface NetProfitWidgetAction {
  label: string;
  to: string;
}

export interface NetProfitWidgetCardViewProps {
  title: string;
  actionsLabel: string;
  actions: readonly NetProfitWidgetAction[];
  profit?: DashboardNetProfitResponse;
  statusLabel?: string;
  showSensitiveData: boolean;
  dateRange: DashboardDateRange;
  comparisonLabel: string;
  chartLabel: string;
  seriesLabel: string;
  formatMonth: (date: number) => string;
  formatTooltipMonth: (date: number) => string;
  formatAmount: DashboardAmountFormatter;
  formatCompactAmount: DashboardAmountFormatter;
}

/**
 * Pure net profit widget card: renders the given profit state without
 * fetching data or depending on query state.
 */
export function NetProfitWidgetCardView({
  title,
  actionsLabel,
  actions,
  profit,
  statusLabel,
  showSensitiveData,
  dateRange,
  comparisonLabel,
  chartLabel,
  seriesLabel,
  formatMonth,
  formatTooltipMonth,
  formatAmount,
  formatCompactAmount,
}: NetProfitWidgetCardViewProps) {
  return (
    <DashboardWidgetCard
      title={title}
      actions={
        <DashboardWidgetCardActionsPopover
          label={actionsLabel}
          actions={actions}
        />
      }
    >
      {profit ? (
        <>
          <div className={styles.comparison}>
            <span className={styles.profitAmount}>
              <DashboardMoney
                amount={profit.current}
                visible={showSensitiveData}
                format={formatAmount}
              />
            </span>
            <span
              className={styles.previousAmount}
              title={`${profit.comparisonFromDate} – ${profit.comparisonToDate}`}
            >
              <DashboardMoney
                amount={profit.previous}
                visible={showSensitiveData}
                format={formatAmount}
              />
              {` ${comparisonLabel}`}
            </span>
          </div>
          <div className={styles.chart}>
            {showSensitiveData ? (
              <NetProfitChart
                ariaLabel={chartLabel}
                seriesLabel={seriesLabel}
                profit={profit}
                dateRange={dateRange}
                formatMonth={formatMonth}
                formatTooltipMonth={formatTooltipMonth}
                formatAmount={formatAmount}
                formatCompactAmount={formatCompactAmount}
              />
            ) : (
              <HiddenDashboardChart height={netProfitChartHeight} />
            )}
          </div>
        </>
      ) : (
        <p className={styles.status} role="status">
          {statusLabel}
        </p>
      )}
    </DashboardWidgetCard>
  );
}
