import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import styles from './AgingWidgetCard.module.css';
import type { DashboardChartSizeProps } from '../dashboardTypes';

export interface AgingBucket {
  label: string;
  amount: number;
  isOverdue: boolean;
}

const chartMargin = { top: 0, right: 0, bottom: 0, left: 0 };

interface AgingChartProps extends DashboardChartSizeProps {
  buckets: readonly AgingBucket[];
}

export function AgingChart({
  buckets,
  width = '100%',
  height = '100%',
}: AgingChartProps) {
  const chartData = buckets.map((bucket) => ({
    ...bucket,
    fill: bucket.isOverdue
      ? 'var(--homepage-overdue-bar)'
      : 'var(--homepage-current-bar)',
  }));

  return (
    <div className={styles.chart} aria-hidden="true">
      <ResponsiveContainer width={width} height={height}>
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
