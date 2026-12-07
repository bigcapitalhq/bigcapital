import { useMemo } from 'react';
import intl from 'react-intl-universal';
import { dashboardComparisonLabels } from '../dashboardData';
import {
  DashboardMoney,
  HiddenDashboardChart,
} from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import {
  useHomepageComparison,
  useHomepageDateRange,
  useHomepageVisibility,
} from '../HomepageProvider';
import { useDashboardNetProfit } from '../queries/useDashboardNetProfit';
import { useDashboardChartCurrencyFormatters } from '../useDashboardChartCurrencyFormatters';
import { NetProfitChart, netProfitChartHeight } from './NetProfitChart';
import styles from './NetProfitWidgetCard.module.css';
import { useAppIntlContext } from '@/components/AppIntlProvider';

export function NetProfitWidgetCard() {
  const { dateRange } = useHomepageDateRange();
  const { comparison } = useHomepageComparison();
  const { showSensitiveData } = useHomepageVisibility();
  const [start, end] = dateRange;
  const result = useDashboardNetProfit(start, end, comparison);
  const profit = result?.isSuccess ? result.data : undefined;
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
  const { formatAmount, formatCompactAmount } =
    useDashboardChartCurrencyFormatters(profit?.currencyCode, currentLocale);

  return (
    <DashboardWidgetCard
      title={intl.get('homepage.net_profit.title')}
      actions={
        <DashboardWidgetCardActionsPopover
          label={intl.get('homepage.widget_actions', {
            title: intl.get('homepage.net_profit.title'),
          })}
          actions={[
            {
              label: intl.get('homepage.net_profit.report_action'),
              to: '/financial-reports/profit-loss-sheet',
            },
          ]}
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
              {` ${intl.get(dashboardComparisonLabels[comparison]).toLocaleLowerCase(currentLocale)}`}
            </span>
          </div>
          <div className={styles.chart}>
            {showSensitiveData ? (
              <NetProfitChart
                ariaLabel={intl.get('homepage.net_profit.chart_label')}
                seriesLabel={intl.get('homepage.net_profit.series_label')}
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
          {result?.isPending
            ? intl.get('homepage.net_profit.loading')
            : intl.get('homepage.net_profit.unavailable')}
        </p>
      )}
    </DashboardWidgetCard>
  );
}
