import intl from 'react-intl-universal';
import {
  useHomepageDateRange,
  useHomepageVisibility,
} from '../HomepageProvider';
import { useDashboardCashFlow } from '../queries/useDashboardCashFlow';
import { useDashboardChartCurrencyFormatters } from '../useDashboardChartCurrencyFormatters';
import { CashFlowWidgetCardSkeleton } from './CashFlowWidgetCardSkeleton';
import { CashFlowWidgetCardView } from './CashFlowWidgetCardView';
import type { CashFlowWidgetAction } from './CashFlowWidgetCardView';
import { useAppIntlContext } from '@/components/AppIntlProvider';

const reportRoute = '/financial-reports/cash-flow';

export function CashFlowWidgetCard() {
  const { dateRange } = useHomepageDateRange();
  const { showSensitiveData } = useHomepageVisibility();
  const { currentLocale } = useAppIntlContext();
  const result = useDashboardCashFlow(...dateRange);
  const cashFlow = result?.isSuccess ? result.data : undefined;
  const { formatAmount, formatCompactAmount } =
    useDashboardChartCurrencyFormatters(cashFlow?.currencyCode, currentLocale);

  const title = intl.get('homepage.cash_flow.title');
  const actionsLabel = intl.get('homepage.widget_actions', { title });
  const actions: CashFlowWidgetAction[] = [
    {
      label: intl.get('homepage.cash_flow.view_statement'),
      to: reportRoute,
    },
  ];
  const cashInLabel = intl.get('homepage.cash_flow.cash_in');
  const cashOutLabel = intl.get('homepage.cash_flow.cash_out');
  const netChangeLabel = intl.get('banking.reconciliation.difference');
  const reportLabel = intl.get('homepage.cash_flow.go_to_statement');

  if (!cashFlow && result?.isPending) {
    return (
      <CashFlowWidgetCardSkeleton
        label={intl.get('homepage.cash_flow.loading')}
        title={title}
        actionsLabel={actionsLabel}
        actions={actions}
        openingBalanceLabel={intl.get('opening_balance')}
        cashInLabel={cashInLabel}
        cashOutLabel={cashOutLabel}
        netChangeLabel={netChangeLabel}
        reportLabel={reportLabel}
        reportTo={reportRoute}
      />
    );
  }

  return (
    <CashFlowWidgetCardView
      title={title}
      subtitle={
        cashFlow
          ? intl.get('homepage.as_of', { date: cashFlow.formattedToDate })
          : undefined
      }
      actionsLabel={actionsLabel}
      actions={actions}
      cashFlow={cashFlow}
      statusLabel={
        cashFlow
          ? undefined
          : intl.get(
              result?.isPending
                ? 'homepage.cash_flow.loading'
                : 'homepage.cash_flow.unavailable',
            )
      }
      showSensitiveData={showSensitiveData}
      chartLabel={intl.get('homepage.cash_flow.chart_label')}
      chartSeriesLabel={intl.get('homepage.cash_flow.cash_balance')}
      formatAmount={formatAmount}
      formatCompactAmount={formatCompactAmount}
      openingBalanceLabel={
        cashFlow
          ? intl.get('homepage.cash_flow.opening_balance', {
              date: cashFlow.formattedFromDate,
            })
          : ''
      }
      cashInLabel={cashInLabel}
      cashOutLabel={cashOutLabel}
      netChangeLabel={netChangeLabel}
      reportLabel={reportLabel}
      reportTo={reportRoute}
    />
  );
}
