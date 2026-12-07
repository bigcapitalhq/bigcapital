import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import type { DashboardBalanceSummaryResponse } from '@bigcapital/sdk-ts';

const chartMargin = { top: 0, right: 0, bottom: 0, left: 0 };

type BalanceDistributionProps = Pick<
  DashboardBalanceSummaryResponse,
  'notYetDue' | 'overdue' | 'total'
>;

export function BalanceDistribution({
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
