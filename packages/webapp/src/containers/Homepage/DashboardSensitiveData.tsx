import intl from 'react-intl-universal';
import { formatDashboardAmount } from './dashboardFormat';
import styles from './DashboardSensitiveData.module.css';

export function HiddenDashboardValue() {
  return (
    <span role="img" aria-label={intl.get('homepage.hidden_value')}>
      ••••••
    </span>
  );
}

interface DashboardMoneyProps<TAmount> {
  amount: TAmount;
  visible: boolean;
  format?: (amount: TAmount) => string;
}

export function DashboardMoney<TAmount extends number | null | undefined>({
  amount,
  visible,
  format = formatDashboardAmount,
}: DashboardMoneyProps<TAmount>) {
  return visible ? format(amount) : <HiddenDashboardValue />;
}

export function HiddenDashboardChart({ height }: { height: number }) {
  return (
    <div className={styles.hiddenChart} style={{ blockSize: height }}>
      {intl.get('homepage.chart_hidden')}
    </div>
  );
}
