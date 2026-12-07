import { eachMonthOfInterval, formatISO } from 'date-fns';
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
  dashboardComparisonLabels,
  type DashboardComparison,
} from '../dashboardData';
import {
  chartAxis,
  chartMargin,
  chartTick,
  createCompactCurrencyFormatter,
  formatChartMonth,
  formatDashboardAmount,
  type DashboardAmountFormatter,
} from '../dashboardFormat';
import {
  DashboardMoney,
  HiddenDashboardChart,
} from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import { useDashboardNetProfit } from '../queries/useDashboardNetProfit';
import styles from './NetProfitWidgetCard.module.css';
import type { DashboardDateRange } from '../dashboardTypes';
import type { DashboardNetProfitResponse } from '@bigcapital/sdk-ts';

interface NetProfitWidgetCardProps {
  dateRange: DashboardDateRange;
  comparison: DashboardComparison;
  showSensitiveData: boolean;
}

interface NetProfitChartProps {
  profit: DashboardNetProfitResponse;
  dateRange: DashboardDateRange;
  formatAmount: DashboardAmountFormatter;
}

const cardTitle = 'Net Profit or Loss';
const profitActions = [
  {
    label: 'View profit and loss report',
    to: '/financial-reports/profit-loss-sheet',
  },
];
const chartHeight = 125;

const formatTooltipMonth = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
}).format;

function NetProfitChart({
  profit,
  dateRange,
  formatAmount,
}: NetProfitChartProps) {
  const [start, end] = dateRange;
  const amounts = new Map(
    profit.history.map(({ date, amount }) => [date, amount]),
  );
  const history = eachMonthOfInterval({ start, end }).map((month) => {
    const date = formatISO(month, { representation: 'date' });
    return { date: Date.parse(date), amount: amounts.get(date) ?? 0 };
  });

  return (
    <ResponsiveContainer width="100%" height={chartHeight}>
      <LineChart
        data={history}
        margin={chartMargin}
        aria-label="Monthly net profit"
      >
        <CartesianGrid vertical={false} stroke="var(--homepage-chart-grid)" />
        <XAxis
          dataKey="date"
          type="number"
          domain={['dataMin', 'dataMax']}
          ticks={history.map(({ date }) => date)}
          tickFormatter={formatChartMonth}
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
          tickFormatter={createCompactCurrencyFormatter(profit.currencyCode)}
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
          name="Net profit"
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

export function NetProfitWidgetCard({
  dateRange,
  comparison,
  showSensitiveData,
}: NetProfitWidgetCardProps) {
  const [start, end] = dateRange;
  const result = useDashboardNetProfit(start, end, comparison);
  const profit = result?.isSuccess ? result.data : undefined;
  const formatAmount: DashboardAmountFormatter = (amount) =>
    formatDashboardAmount(amount, profit?.currencyCode);

  return (
    <DashboardWidgetCard
      title={cardTitle}
      actions={
        <DashboardWidgetCardActionsPopover
          label={`${cardTitle} actions`}
          actions={profitActions}
        />
      }
    >
      {profit ? (
        <>
          <div className={styles.comparison}>
            <span className={styles.profitAmount}>
              <DashboardMoney
                amount={profit.current}
                visible={showSensitiveData}
                format={formatAmount}
              />
            </span>
            <span
              className={styles.previousAmount}
              title={`${profit.comparisonFromDate} – ${profit.comparisonToDate}`}
            >
              <DashboardMoney
                amount={profit.previous}
                visible={showSensitiveData}
                format={formatAmount}
              />
              {` ${dashboardComparisonLabels[comparison].toLowerCase()}`}
            </span>
          </div>
          <div className={styles.chart}>
            {showSensitiveData ? (
              <NetProfitChart
                profit={profit}
                dateRange={dateRange}
                formatAmount={formatAmount}
              />
            ) : (
              <HiddenDashboardChart height={chartHeight} />
            )}
          </div>
        </>
      ) : (
        <p className={styles.status} role="status">
          {result?.isPending ? 'Loading net profit…' : 'Net profit unavailable'}
        </p>
      )}
    </DashboardWidgetCard>
  );
}
