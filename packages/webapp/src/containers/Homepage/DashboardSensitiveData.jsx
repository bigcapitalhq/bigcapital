import { formatDashboardAmount } from './dashboardFormat';
import styles from './DashboardSensitiveData.module.css';

export function HiddenDashboardValue() {
  return (
    <span role="img" aria-label="Hidden value">
      ••••••
    </span>
  );
}

export function DashboardMoney({
  amount,
  visible,
  format = formatDashboardAmount,
}) {
  return visible ? format(amount) : <HiddenDashboardValue />;
}

export function HiddenDashboardChart({ height }) {
  return (
    <div className={styles.hiddenChart} style={{ blockSize: height }}>
      Chart hidden
    </div>
  );
}
