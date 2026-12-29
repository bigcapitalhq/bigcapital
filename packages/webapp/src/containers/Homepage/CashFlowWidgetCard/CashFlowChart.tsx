import { useMemo } from 'react';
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
import type { DashboardChartSizeProps } from '../dashboardTypes';
import type { DashboardCashFlowResponse } from '@bigcapital/sdk-ts';

interface CashFlowChartProps extends DashboardChartSizeProps {
  cashFlow: DashboardCashFlowResponse;
  label: string;
  seriesLabel: string;
  formatCompactAmount: DashboardAmountFormatter;
}

export const cashFlowChartHeight = 158;

export function CashFlowChart({
  cashFlow,
  label,
  seriesLabel,
  formatCompactAmount,
  width = '100%',
  height = cashFlowChartHeight,
}: CashFlowChartProps) {
  const { openingBalancePoint, history: cashBalanceHistory } = cashFlow;
  const { history, ticks, pointsByTimestamp } = useMemo(() => {
    const closingPoints = cashBalanceHistory.map((point) => ({
      ...point,
      timestamp: Date.parse(`${point.date}T23:59:59.999Z`),
    }));
    const history = [
      {
        ...openingBalancePoint,
        timestamp: Date.parse(openingBalancePoint.date),
      },
      ...closingPoints,
    ];
    return {
      history,
      ticks: closingPoints.map(({ timestamp }) => timestamp),
      pointsByTimestamp: new Map(
        history.map((point) => [point.timestamp, point]),
      ),
    };
  }, [cashBalanceHistory, openingBalancePoint]);

  return (
    <ResponsiveContainer width={width} height={height}>
      <AreaChart data={history} margin={chartMargin} aria-label={label}>
        <CartesianGrid vertical={false} stroke="var(--homepage-chart-grid)" />
        <XAxis
          dataKey="timestamp"
          type="number"
          domain={['dataMin', 'dataMax']}
          ticks={ticks}
          tickFormatter={(timestamp: number) =>
            pointsByTimestamp.get(timestamp)?.formattedAxisDate ?? ''
          }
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
          content={(props) => {
            const point = pointsByTimestamp.get(Number(props.label));
            return point ? (
              <DashboardChartTooltip
                {...props}
                formatLabel={() => point.formattedDate}
                formatValue={() => point.formattedBalance}
              />
            ) : null;
          }}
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
