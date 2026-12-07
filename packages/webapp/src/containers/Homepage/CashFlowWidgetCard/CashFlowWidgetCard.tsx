import { Classes } from '@blueprintjs/core';
import classNames from 'classnames';
import { Link } from 'react-router-dom';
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
  createCompactCurrencyFormatter,
  formatDashboardAmount,
  type DashboardAmountFormatter,
} from '../dashboardFormat';
import {
  DashboardMoney,
  HiddenDashboardChart,
} from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import { useDashboardCashFlow } from '../queries/useDashboardCashFlow';
import styles from './CashFlowWidgetCard.module.css';
import type { DashboardDateRange } from '../dashboardTypes';
import type { DashboardCashFlowResponse } from '@bigcapital/sdk-ts';

interface CashFlowWidgetCardProps {
  dateRange: DashboardDateRange;
  showSensitiveData: boolean;
}

interface CashFlowChartProps {
  cashFlow: DashboardCashFlowResponse;
  formatAmount: DashboardAmountFormatter;
}

interface CashFlowMetricsProps extends CashFlowChartProps {
  showSensitiveData: boolean;
}

const reportRoute = '/financial-reports/cash-flow';
const cardTitle = 'Cash In and Cash Out';
const cashFlowActions = [
  { label: 'View cash flow statement', to: reportRoute },
];

const chartHeight = 158;

const formatChartDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
}).format;

const formatTooltipDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
}).format;

function CashFlowChart({ cashFlow, formatAmount }: CashFlowChartProps) {
  const history = [
    { date: Date.parse(cashFlow.fromDate), balance: cashFlow.openingBalance },
    ...cashFlow.history.map(({ date, balance }) => ({
      date: Date.parse(`${date}T23:59:59.999Z`),
      balance,
    })),
  ];

  return (
    <ResponsiveContainer width="100%" height={chartHeight}>
      <AreaChart
        data={history}
        margin={chartMargin}
        aria-label="Cash balance over the selected period"
      >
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
          tickFormatter={createCompactCurrencyFormatter(cashFlow.currencyCode)}
          tick={chartTick}
          tickMargin={8}
          tickLine={false}
          axisLine={chartAxis}
          width={68}
        />
        <ChartTooltip
          content={
            <DashboardChartTooltip
              formatLabel={(date) => formatTooltipDate(Number(date))}
              formatValue={formatAmount}
            />
          }
          offset={0}
          isAnimationActive={false}
        />
        <Area
          name="Cash balance"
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

function CashFlowMetrics({
  cashFlow,
  showSensitiveData,
  formatAmount,
}: CashFlowMetricsProps) {
  const balances: [label: string, amount: number][] = [
    [`Cash as on ${cashFlow.formattedFromDate}`, cashFlow.openingBalance],
    ['Cash In', cashFlow.cashIn],
    ['Cash Out', cashFlow.cashOut],
    ['Difference', cashFlow.netChange],
  ];

  return (
    <dl className={styles.metrics}>
      {balances.map(([label, amount]) => (
        <div className={cardStyles.metric} key={label}>
          <dt>{label}</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={amount}
              visible={showSensitiveData}
              format={formatAmount}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function CashFlowWidgetCard({
  dateRange,
  showSensitiveData,
}: CashFlowWidgetCardProps) {
  const result = useDashboardCashFlow(...dateRange);
  const cashFlow = result?.isSuccess ? result.data : undefined;
  const formatAmount: DashboardAmountFormatter = (amount) =>
    formatDashboardAmount(amount, cashFlow?.currencyCode);

  return (
    <DashboardWidgetCard
      className={styles.card}
      title={cardTitle}
      subtitle={cashFlow ? `As of ${cashFlow.formattedToDate}` : undefined}
      actions={
        <DashboardWidgetCardActionsPopover
          label={`${cardTitle} actions`}
          actions={cashFlowActions}
        />
      }
    >
      <div className={styles.chartColumn}>
        {cashFlow ? (
          showSensitiveData ? (
            <CashFlowChart cashFlow={cashFlow} formatAmount={formatAmount} />
          ) : (
            <HiddenDashboardChart height={chartHeight} />
          )
        ) : (
          <p className={styles.status} role="status">
            {result?.isPending ? 'Loading cash flow…' : 'Cash flow unavailable'}
          </p>
        )}
        <Link
          className={classNames(
            styles.reportButton,
            Classes.BUTTON,
            Classes.MINIMAL,
            Classes.SMALL,
          )}
          to={reportRoute}
        >
          Go to cash flow summary statement
        </Link>
      </div>
      {cashFlow ? (
        <CashFlowMetrics
          cashFlow={cashFlow}
          showSensitiveData={showSensitiveData}
          formatAmount={formatAmount}
        />
      ) : null}
    </DashboardWidgetCard>
  );
}
