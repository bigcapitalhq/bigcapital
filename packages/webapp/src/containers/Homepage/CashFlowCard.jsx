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
import styles from './CashFlowCard.module.css';
import { DashboardCard } from './DashboardCard';
import cardStyles from './DashboardCard.module.css';
import { DashboardChartTooltip } from './DashboardChartTooltip';
import {
  chartAxis,
  chartMargin,
  chartTick,
  createCompactCurrencyFormatter,
  formatDashboardAmount,
} from './dashboardFormat';
import { DashboardMoney, HiddenDashboardChart } from './DashboardSensitiveData';
import { useDashboardCashFlow } from './queries/useDashboardCashFlow';

const reportRoute = '/financial-reports/cash-flow';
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
function CashFlowChart({ cashFlow, formatAmount }) {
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
              formatLabel={formatTooltipDate}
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

function CashFlowMetrics({ cashFlow, showSensitiveData, formatAmount }) {
  const balances = [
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

export function CashFlowCard({ dateRange, showSensitiveData }) {
  const result = useDashboardCashFlow(...dateRange);
  const cashFlow = result?.isSuccess ? result.data : undefined;
  const formatAmount = (amount) =>
    formatDashboardAmount(amount, cashFlow.currencyCode);

  return (
    <DashboardCard
      className={styles.card}
      title="Cash In and Cash Out"
      subtitle={cashFlow ? `As of ${cashFlow.formattedToDate}` : undefined}
      actions={cashFlowActions}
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
    </DashboardCard>
  );
}
