import { eachMonthOfInterval, formatISO } from 'date-fns';
import { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardChartTooltip } from '../DashboardChartTooltip';
import {
  chartAxis,
  chartMargin,
  chartTick,
  type DashboardAmountFormatter,
} from '../dashboardFormat';
import type {
  DashboardChartSizeProps,
  DashboardDateRange,
} from '../dashboardTypes';
import type { DashboardNetProfitResponse } from '@bigcapital/sdk-ts';

interface NetProfitChartProps extends DashboardChartSizeProps {
  ariaLabel: string;
  seriesLabel: string;
  profit: DashboardNetProfitResponse;
  dateRange: DashboardDateRange;
  formatMonth: (date: number) => string;
  formatTooltipMonth: (date: number) => string;
  formatAmount: DashboardAmountFormatter;
  formatCompactAmount: DashboardAmountFormatter;
}

export const netProfitChartHeight = 125;

export function NetProfitChart({
  ariaLabel,
  seriesLabel,
  profit,
  dateRange,
  formatMonth,
  formatTooltipMonth,
  formatAmount,
  formatCompactAmount,
  width = '100%',
  height = netProfitChartHeight,
}: NetProfitChartProps) {
  const [start, end] = dateRange;
  const { history: profitHistory } = profit;
  const { history, ticks } = useMemo(() => {
    const amounts = new Map(
      profitHistory.map(({ date, amount }) => [date, amount]),
    );
    const history = eachMonthOfInterval({ start, end }).map((month) => {
      const date = formatISO(month, { representation: 'date' });
      return { date: Date.parse(date), amount: amounts.get(date) ?? 0 };
    });
    return { history, ticks: history.map(({ date }) => date) };
  }, [end, profitHistory, start]);

  return (
    <ResponsiveContainer width={width} height={height}>
      <LineChart data={history} margin={chartMargin} aria-label={ariaLabel}>
        <CartesianGrid vertical={false} stroke="var(--homepage-chart-grid)" />
        <XAxis
          dataKey="date"
          type="number"
          domain={['dataMin', 'dataMax']}
          ticks={ticks}
          tickFormatter={formatMonth}
          tick={chartTick}
          tickMargin={11}
          tickSize={4}
          axisLine={chartAxis}
          tickLine={chartAxis}
          height={29}
          interval="preserveStartEnd"
          padding={{ right: 12 }}
        />
        <YAxis
          domain={['auto', 'auto']}
          tickCount={3}
          tickFormatter={formatCompactAmount}
          tick={chartTick}
          tickMargin={8}
          tickLine={false}
          axisLine={chartAxis}
          width={68}
        />
        <ChartTooltip
          content={
            <DashboardChartTooltip
              formatLabel={(date) => formatTooltipMonth(Number(date))}
              formatValue={formatAmount}
            />
          }
          offset={0}
          isAnimationActive={false}
        />
        <Line
          name={seriesLabel}
          dataKey="amount"
          type="linear"
          stroke="var(--homepage-chart-line)"
          strokeWidth={1.5}
          dot={history.length === 1}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
