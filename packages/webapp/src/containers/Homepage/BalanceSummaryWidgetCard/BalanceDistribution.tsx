import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import type { DashboardChartSizeProps } from '../dashboardTypes';
import type { DashboardBalanceSummaryResponse } from '@bigcapital/sdk-ts';

const chartMargin = { top: 0, right: 0, bottom: 0, left: 0 };

type BalanceDistributionProps = Pick<
  DashboardBalanceSummaryResponse,
  'notYetDue' | 'overdue' | 'total'
> &
  DashboardChartSizeProps;

export function BalanceDistribution({
  notYetDue,
  overdue,
  total,
  width = '100%',
  height = 6,
}: BalanceDistributionProps) {
  return (
    <ResponsiveContainer width={width} height={height}>
      <BarChart
        data={[{ notYetDue, overdue }]}
        layout="vertical"
        margin={chartMargin}
        barCategoryGap={0}
        accessibilityLayer={false}
      >
        <XAxis type="number" domain={[0, total]} hide />
        <YAxis type="category" hide />
        <Bar
          dataKey="notYetDue"
          stackId="balance"
          fill="var(--homepage-balance-track)"
          isAnimationActive={false}
        />
        <Bar
          dataKey="overdue"
          stackId="balance"
          fill="var(--homepage-balance-overdue)"
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
