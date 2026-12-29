import { DashboardMoney } from '../DashboardSensitiveData';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import styles from './CashFlowWidgetCard.module.css';
import type { DashboardAmountFormatter } from '../dashboardFormat';
import type { DashboardCashFlowResponse } from '@bigcapital/sdk-ts';

interface CashFlowMetricsProps {
  cashFlow: DashboardCashFlowResponse;
  openingBalanceLabel: string;
  cashInLabel: string;
  cashOutLabel: string;
  netChangeLabel: string;
  showSensitiveData: boolean;
  formatAmount: DashboardAmountFormatter;
}

export function CashFlowMetrics({
  cashFlow,
  openingBalanceLabel,
  cashInLabel,
  cashOutLabel,
  netChangeLabel,
  showSensitiveData,
  formatAmount,
}: CashFlowMetricsProps) {
  const metrics = [
    ['openingBalance', openingBalanceLabel],
    ['cashIn', cashInLabel],
    ['cashOut', cashOutLabel],
    ['netChange', netChangeLabel],
  ] as const;

  return (
    <dl className={styles.metrics}>
      {metrics.map(([key, label]) => (
        <div className={cardStyles.metric} key={key}>
          <dt>{label}</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={cashFlow[key]}
              visible={showSensitiveData}
              format={formatAmount}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}
