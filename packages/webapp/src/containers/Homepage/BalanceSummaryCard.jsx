import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import styles from './BalanceSummaryCard.module.css';
import { DashboardCard } from './DashboardCard';
import cardStyles from './DashboardCard.module.css';
import { DashboardMoney, HiddenDashboardValue } from './DashboardSensitiveData';

const chartMargin = { top: 0, right: 0, bottom: 0, left: 0 };

function BalanceDistribution({ notYetDue, overdue, total }) {
  return (
    <ResponsiveContainer width="100%" height={6}>
      <BarChart
        data={[{ notYetDue, overdue }]}
        layout="vertical"
        margin={chartMargin}
        accessibilityLayer={false}
      >
        <XAxis type="number" domain={[0, total]} hide />
        <YAxis type="category" hide />
        <Bar
          dataKey="notYetDue"
          stackId="balance"
          fill="var(--homepage-balance-track)"
          barSize={6}
          isAnimationActive={false}
        />
        <Bar
          dataKey="overdue"
          stackId="balance"
          fill="var(--homepage-balance-overdue)"
          barSize={6}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function BalanceSummaryCard({ balance, showSensitiveData }) {
  const overduePercentage = Math.round((balance.overdue / balance.total) * 100);

  return (
    <DashboardCard
      className={styles.card}
      title={balance.summaryTitle}
      actions={[balance.transactions]}
    >
      <p className={styles.total}>
        <span className={cardStyles.amount}>
          <DashboardMoney amount={balance.total} visible={showSensitiveData} />
        </span>
      </p>
      <div className={styles.caption}>
        <span>{balance.summaryDescription}</span>
        <span className={styles.percentage}>
          {showSensitiveData ? (
            `${overduePercentage}%`
          ) : (
            <HiddenDashboardValue />
          )}
          {' overdue'}
        </span>
      </div>
      <div className={styles.distribution} aria-hidden="true">
        {showSensitiveData ? (
          <BalanceDistribution
            notYetDue={balance.notYetDue}
            overdue={balance.overdue}
            total={balance.total}
          />
        ) : null}
      </div>
      <dl className={styles.breakdown}>
        <div className={styles.balance}>
          <dt className={styles.notDue}>Not yet due</dt>
          <dd>
            <DashboardMoney
              amount={balance.notYetDue}
              visible={showSensitiveData}
            />
          </dd>
        </div>
        <div className={styles.balance}>
          <dt className={styles.overdue}>Overdue</dt>
          <dd>
            <DashboardMoney
              amount={balance.overdue}
              visible={showSensitiveData}
            />
          </dd>
        </div>
      </dl>
    </DashboardCard>
  );
}
