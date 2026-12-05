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
  formatChartMonth,
  formatWholeDollars,
} from './dashboardFormat';
import { DashboardMoney, HiddenDashboardChart } from './DashboardSensitiveData';

const reportRoute = '/financial-reports/cash-flow';
const cashFlowActions = [
  { label: 'View cash flow statement', to: reportRoute },
];

const monthTicks = [2, 3, 4, 5, 6, 7].map((month) => Date.UTC(2026, month, 1));
const balanceTicks = [0, 5000, 10000, 15000];
const chartHeight = 158;

const formatTooltipDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
}).format;
const formatBalanceTick = (amount) =>
  amount >= 1000 ? `$${amount / 1000}k` : formatWholeDollars(amount);

function CashFlowChart({ history }) {
  return (
    <ResponsiveContainer width="100%" height={chartHeight}>
      <AreaChart
        data={history}
        margin={chartMargin}
        aria-label="Cash balance from March to August"
      >
        <CartesianGrid vertical={false} stroke="var(--homepage-chart-grid)" />
        <XAxis
          dataKey="date"
          type="number"
          domain={['dataMin', 'dataMax']}
          ticks={monthTicks}
          tickFormatter={formatChartMonth}
          tick={chartTick}
          tickMargin={11}
          tickSize={4}
          axisLine={chartAxis}
          tickLine={chartAxis}
          height={29}
          interval="preserveStartEnd"
        />
        <YAxis
          domain={[0, 15000]}
          ticks={balanceTicks}
          tickFormatter={formatBalanceTick}
          tick={chartTick}
          tickMargin={8}
          tickLine={false}
          axisLine={chartAxis}
          width={36}
        />
        <ChartTooltip
          content={<DashboardChartTooltip formatLabel={formatTooltipDate} />}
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

export function CashFlowCard({ cashFlow, showSensitiveData }) {
  return (
    <DashboardCard
      className={styles.card}
      title="Cash In and Cash Out"
      subtitle={cashFlow.asOf}
      actions={cashFlowActions}
    >
      <div className={styles.chartColumn}>
        {showSensitiveData ? (
          <CashFlowChart history={cashFlow.history} />
        ) : (
          <HiddenDashboardChart height={chartHeight} />
        )}
        <Link className={styles.reportLink} to={reportRoute}>
          Go to cash flow summary statement
        </Link>
      </div>
      <dl className={styles.metrics}>
        {cashFlow.balances.map(({ label, amount }) => (
          <div className={cardStyles.metric} key={label}>
            <dt>{label}</dt>
            <dd className={cardStyles.amount}>
              <DashboardMoney amount={amount} visible={showSensitiveData} />
            </dd>
          </div>
        ))}
      </dl>
    </DashboardCard>
  );
}
