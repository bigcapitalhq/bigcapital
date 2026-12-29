import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type AxisDomain,
} from 'recharts';
import { DashboardChartTooltip } from '../DashboardChartTooltip';
import {
  chartAxis,
  chartMargin,
  chartTick,
  type DashboardAmountFormatter,
} from '../dashboardFormat';
import type { DashboardChartSizeProps } from '../dashboardTypes';
import type { DashboardIncomeAndExpensesResponse } from '@bigcapital/sdk-ts';

interface IncomeExpensesChartProps extends DashboardChartSizeProps {
  ariaLabel: string;
  history: DashboardIncomeAndExpensesResponse['history'];
  series: readonly {
    key: 'income' | 'expenses';
    label: string;
    color: string;
  }[];
  formatMonth: (date: number) => string;
  formatTooltipMonth: (date: number) => string;
  formatAmount: DashboardAmountFormatter;
  formatCompactAmount: DashboardAmountFormatter;
}

export const incomeExpensesChartHeight = 125;

const axisDomain: AxisDomain = [
  (minimum) => Math.min(0, minimum),
  (maximum) => Math.max(1, maximum),
];

export function IncomeExpensesChart({
  ariaLabel,
  history,
  series,
  formatMonth,
  formatTooltipMonth,
  formatAmount,
  formatCompactAmount,
  width = '100%',
  height = incomeExpensesChartHeight,
}: IncomeExpensesChartProps) {
  return (
    <ResponsiveContainer width={width} height={height}>
      <LineChart aria-label={ariaLabel} data={history} margin={chartMargin}>
        <CartesianGrid vertical={false} stroke="var(--homepage-chart-grid)" />
        <XAxis
          dataKey="date"
          tickFormatter={(date: string) => formatMonth(Date.parse(date))}
          tick={chartTick}
          tickMargin={10}
          tickLine={false}
          axisLine={chartAxis}
          interval="preserveStartEnd"
          padding={{ left: 8, right: 8 }}
        />
        <YAxis
          domain={axisDomain}
          tickCount={5}
          tickFormatter={formatCompactAmount}
          tick={chartTick}
          tickMargin={8}
          tickLine={false}
          axisLine={false}
          width={58}
        />
        <Tooltip
          content={
            <DashboardChartTooltip
              formatLabel={(date) =>
                formatTooltipMonth(Date.parse(String(date)))
              }
              formatValue={formatAmount}
            />
          }
          isAnimationActive={false}
        />
        {series.map(({ key, label, color }) => (
          <Line
            key={key}
            name={label}
            dataKey={key}
            type="linear"
            stroke={color}
            strokeWidth={1.5}
            dot={history.length === 1}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
