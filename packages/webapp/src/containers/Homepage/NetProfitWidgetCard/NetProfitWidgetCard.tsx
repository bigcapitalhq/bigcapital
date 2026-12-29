import { useMemo } from 'react';
import intl from 'react-intl-universal';
import { dashboardComparisonLabels } from '../dashboardData';
import {
  useHomepageComparison,
  useHomepageDateRange,
  useHomepageVisibility,
} from '../HomepageProvider';
import { useDashboardNetProfit } from '../queries/useDashboardNetProfit';
import { useDashboardChartCurrencyFormatters } from '../useDashboardChartCurrencyFormatters';
import { NetProfitWidgetCardSkeleton } from './NetProfitWidgetCardSkeleton';
import { NetProfitWidgetCardView } from './NetProfitWidgetCardView';
import type { NetProfitWidgetAction } from './NetProfitWidgetCardView';
import { useAppIntlContext } from '@/components/AppIntlProvider';

const reportRoute = '/financial-reports/profit-loss-sheet';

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

  const title = intl.get('homepage.net_profit.title');
  const actionsLabel = intl.get('homepage.widget_actions', { title });
  const actions: NetProfitWidgetAction[] = [
    {
      label: intl.get('homepage.net_profit.report_action'),
      to: reportRoute,
    },
  ];
  const comparisonLabel = intl
    .get(dashboardComparisonLabels[comparison])
    .toLocaleLowerCase(currentLocale);

  if (!profit && result?.isPending) {
    return (
      <NetProfitWidgetCardSkeleton
        label={intl.get('homepage.net_profit.loading')}
        title={title}
        actionsLabel={actionsLabel}
        actions={actions}
        comparisonLabel={comparisonLabel}
      />
    );
  }

  return (
    <NetProfitWidgetCardView
      title={title}
      actionsLabel={actionsLabel}
      actions={actions}
      profit={profit}
      statusLabel={
        profit
          ? undefined
          : intl.get(
              result?.isPending
                ? 'homepage.net_profit.loading'
                : 'homepage.net_profit.unavailable',
            )
      }
      showSensitiveData={showSensitiveData}
      dateRange={dateRange}
      comparisonLabel={comparisonLabel}
      chartLabel={intl.get('homepage.net_profit.chart_label')}
      seriesLabel={intl.get('homepage.net_profit.series_label')}
      formatMonth={formatMonth}
      formatTooltipMonth={formatTooltipMonth}
      formatAmount={formatAmount}
      formatCompactAmount={formatCompactAmount}
    />
  );
}
