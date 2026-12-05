import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import styles from './AgingCard.module.css';
import { DashboardCard } from './DashboardCard';
import { formatWholeDollars } from './dashboardFormat';
import { DashboardMoney } from './DashboardSensitiveData';

const chartMargin = { top: 0, right: 0, bottom: 0, left: 0 };

function AgingChart({ buckets }) {
  const chartData = buckets.map((bucket) => ({
    ...bucket,
    fill: bucket.isOverdue
      ? 'var(--homepage-overdue-bar)'
      : 'var(--homepage-current-bar)',
  }));

  return (
    <div className={styles.chart} aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          layout="vertical"
          margin={chartMargin}
          accessibilityLayer={false}
        >
          <XAxis type="number" domain={[0, 'dataMax']} hide />
          <YAxis type="category" dataKey="label" hide />
          <Bar
            dataKey="amount"
            barSize={10}
            radius={1.5}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AgingCard({ balance, showSensitiveData }) {
  const actions = [{ label: 'View aging summary', to: balance.agingReport }];

  return (
    <DashboardCard
      className={styles.card}
      title={balance.agingTitle}
      actions={actions}
    >
      <div className={styles.totals}>
        <span className={styles.total}>
          <DashboardMoney amount={balance.total} visible={showSensitiveData} />
        </span>
        <span className={styles.overdue}>
          <DashboardMoney
            amount={balance.overdue}
            visible={showSensitiveData}
            format={formatWholeDollars}
          />
          {' overdue'}
        </span>
      </div>
      <div className={styles.columnLabels}>
        <span>Days overdue</span>
        <span>Balance</span>
      </div>
      <div className={styles.breakdown}>
        <ul className={styles.rows}>
          {balance.buckets.map(({ label, amount }) => (
            <li className={styles.row} key={label}>
              <span>{label}</span>
              <span className={styles.rowAmount}>
                <DashboardMoney
                  amount={amount}
                  visible={showSensitiveData}
                  format={formatWholeDollars}
                />
              </span>
            </li>
          ))}
        </ul>
        {showSensitiveData ? <AgingChart buckets={balance.buckets} /> : null}
      </div>
    </DashboardCard>
  );
}
