import { Classes } from '@blueprintjs/core';
import classNames from 'classnames';
import intl from 'react-intl-universal';
import { Link } from 'react-router-dom';
import { HiddenDashboardChart } from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import {
  useHomepageDateRange,
  useHomepageVisibility,
} from '../HomepageProvider';
import { useDashboardCashFlow } from '../queries/useDashboardCashFlow';
import { useDashboardChartCurrencyFormatters } from '../useDashboardChartCurrencyFormatters';
import { CashFlowChart } from './CashFlowChart';
import { CashFlowMetrics } from './CashFlowMetrics';
import styles from './CashFlowWidgetCard.module.css';
import { useAppIntlContext } from '@/components/AppIntlProvider';

const reportRoute = '/financial-reports/cash-flow';
const chartHeight = 158;

export function CashFlowWidgetCard() {
  const { dateRange } = useHomepageDateRange();
  const { showSensitiveData } = useHomepageVisibility();
  const { currentLocale } = useAppIntlContext();
  const result = useDashboardCashFlow(...dateRange);
  const cashFlow = result?.isSuccess ? result.data : undefined;
  const { formatAmount, formatCompactAmount } =
    useDashboardChartCurrencyFormatters(cashFlow?.currencyCode, currentLocale);

  return (
    <DashboardWidgetCard
      className={styles.card}
      title={intl.get('homepage.cash_flow.title')}
      subtitle={
        cashFlow
          ? intl.get('homepage.as_of', { date: cashFlow.formattedToDate })
          : undefined
      }
      actions={
        <DashboardWidgetCardActionsPopover
          label={intl.get('homepage.widget_actions', {
            title: intl.get('homepage.cash_flow.title'),
          })}
          actions={[
            {
              label: intl.get('homepage.cash_flow.view_statement'),
              to: reportRoute,
            },
          ]}
        />
      }
    >
      <div className={styles.chartColumn}>
        {cashFlow ? (
          showSensitiveData ? (
            <CashFlowChart
              cashFlow={cashFlow}
              label={intl.get('homepage.cash_flow.chart_label')}
              seriesLabel={intl.get('homepage.cash_flow.cash_balance')}
              formatCompactAmount={formatCompactAmount}
              height={chartHeight}
            />
          ) : (
            <HiddenDashboardChart height={chartHeight} />
          )
        ) : (
          <p className={styles.status} role="status">
            {result?.isPending
              ? intl.get('homepage.cash_flow.loading')
              : intl.get('homepage.cash_flow.unavailable')}
          </p>
        )}
        <Link
          className={classNames(
            styles.reportButton,
            Classes.BUTTON,
            Classes.MINIMAL,
            Classes.SMALL,
          )}
          to={reportRoute}
        >
          {intl.get('homepage.cash_flow.go_to_statement')}
        </Link>
      </div>

      {cashFlow ? (
        <CashFlowMetrics
          cashFlow={cashFlow}
          openingBalanceLabel={intl.get('homepage.cash_flow.opening_balance', {
            date: cashFlow.formattedFromDate,
          })}
          cashInLabel={intl.get('homepage.cash_flow.cash_in')}
          cashOutLabel={intl.get('homepage.cash_flow.cash_out')}
          netChangeLabel={intl.get('banking.reconciliation.difference')}
          showSensitiveData={showSensitiveData}
          formatAmount={formatAmount}
        />
      ) : null}
    </DashboardWidgetCard>
  );
}
