import {
  Area,
  AreaChart,
  CartesianGrid,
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
import type { DashboardCashFlowResponse } from '@bigcapital/sdk-ts';

interface CashFlowChartProps {
  cashFlow: DashboardCashFlowResponse;
  label: string;
  seriesLabel: string;
  formatAmount: DashboardAmountFormatter;
  formatCompactAmount: DashboardAmountFormatter;
  formatChartDate: (date: number) => string;
  formatTooltipDate: (date: string | number) => string;
  height: number;
}

export function CashFlowChart({
  cashFlow,
  label,
  seriesLabel,
  formatAmount,
  formatCompactAmount,
  formatChartDate,
  formatTooltipDate,
  height,
}: CashFlowChartProps) {
  const history = [
    { date: Date.parse(cashFlow.fromDate), balance: cashFlow.openingBalance },
    ...cashFlow.history.map(({ date, balance }) => ({
      date: Date.parse(`${date}T23:59:59.999Z`),
      balance,
    })),
  ];

  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={history} margin={chartMargin} aria-label={label}>
        <CartesianGrid vertical={false} stroke="var(--homepage-chart-grid)" />
        <XAxis
          dataKey="date"
          type="number"
          domain={['dataMin', 'dataMax']}
          ticks={history.slice(1).map(({ date }) => date)}
          tickFormatter={formatChartDate}
          tick={chartTick}
          tickMargin={11}
          tickSize={4}
          axisLine={chartAxis}
          tickLine={chartAxis}
          height={29}
          interval="preserveStartEnd"
        />
        <YAxis
          domain={['auto', 'auto']}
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
              formatLabel={formatTooltipDate}
              formatValue={formatAmount}
            />
          }
          offset={0}
          isAnimationActive={false}
        />
        <Area
          name={seriesLabel}
          dataKey="balance"
          type="stepAfter"
          stroke="var(--homepage-chart-line)"
          fill="var(--homepage-cash-fill)"
          fillOpacity={1}
          strokeWidth={1.5}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
