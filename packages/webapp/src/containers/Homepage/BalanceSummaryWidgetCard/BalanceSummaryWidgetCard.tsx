import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import {
  DashboardMoney,
  HiddenDashboardValue,
} from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import styles from './BalanceSummaryWidgetCard.module.css';
import type { DashboardBalanceSummaryResponse } from '@bigcapital/sdk-ts';
import type { UseQueryResult } from '@tanstack/react-query';
import { formattedAmount } from '@/utils';

const chartMargin = { top: 0, right: 0, bottom: 0, left: 0 };

type BalanceDistributionProps = Pick<
  DashboardBalanceSummaryResponse,
  'notYetDue' | 'overdue' | 'total'
>;

interface BalanceSummaryProps {
  balance: DashboardBalanceSummaryResponse;
  description: string;
  showSensitiveData: boolean;
}

interface BalanceSummaryWidgetCardProps {
  config: {
    summaryTitle: string;
    summaryDescription: string;
    transactions: { label: string; to: string };
  };
  summary?: UseQueryResult<DashboardBalanceSummaryResponse>;
  showSensitiveData: boolean;
}

function BalanceDistribution({
  notYetDue,
  overdue,
  total,
}: BalanceDistributionProps) {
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

function BalanceSummary({
  balance,
  description,
  showSensitiveData,
}: BalanceSummaryProps) {
  const { total, notYetDue, overdue, currencyCode } = balance;
  const overduePercentage = total > 0 ? Math.round((overdue / total) * 100) : 0;
  const format = (amount: number) => formattedAmount(amount, currencyCode);

  return (
    <>
      <p className={styles.total}>
        <span className={cardStyles.amount}>
          <DashboardMoney
            amount={total}
            visible={showSensitiveData}
            format={format}
          />
        </span>
      </p>
      <div className={styles.caption}>
        <span>{description}</span>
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
        {showSensitiveData && total > 0 ? (
          <BalanceDistribution
            notYetDue={notYetDue}
            overdue={overdue}
            total={total}
          />
        ) : null}
      </div>
      <dl className={styles.breakdown}>
        <div className={styles.balance}>
          <dt className={styles.notDue}>Not yet due</dt>
          <dd>
            <DashboardMoney
              amount={notYetDue}
              visible={showSensitiveData}
              format={format}
            />
          </dd>
        </div>
        <div className={styles.balance}>
          <dt className={styles.overdue}>Overdue</dt>
          <dd>
            <DashboardMoney
              amount={overdue}
              visible={showSensitiveData}
              format={format}
            />
          </dd>
        </div>
      </dl>
    </>
  );
}

export function BalanceSummaryWidgetCard({
  config,
  summary,
  showSensitiveData,
}: BalanceSummaryWidgetCardProps) {
  const balance = summary?.isSuccess ? summary.data : undefined;

  return (
    <DashboardWidgetCard
      className={styles.card}
      title={config.summaryTitle}
      subtitle={balance ? `As of ${balance.formattedAsDate}` : undefined}
      actions={
        <DashboardWidgetCardActionsPopover
          label={`${config.summaryTitle} actions`}
          actions={[config.transactions]}
        />
      }
    >
      {balance ? (
        <BalanceSummary
          balance={balance}
          description={config.summaryDescription}
          showSensitiveData={showSensitiveData}
        />
      ) : (
        <p className={styles.status} role="status">
          {summary?.isPending ? 'Loading balance…' : 'Balance unavailable'}
        </p>
      )}
    </DashboardWidgetCard>
  );
}
