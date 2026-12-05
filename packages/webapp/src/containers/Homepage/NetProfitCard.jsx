import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardCard } from './DashboardCard';
import { DashboardChartTooltip } from './DashboardChartTooltip';
import {
  chartAxis,
  chartMargin,
  chartTick,
  formatChartMonth,
  formatWholeDollars,
} from './dashboardFormat';
import { DashboardMoney, HiddenDashboardChart } from './DashboardSensitiveData';
import styles from './NetProfitCard.module.css';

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

function NetProfitChart({ history }) {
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
          tickFormatter={formatWholeDollars}
          tick={chartTick}
          tickMargin={8}
          tickLine={false}
          axisLine={chartAxis}
          width={42}
        />
        <ChartTooltip
          content={<DashboardChartTooltip formatLabel={formatTooltipMonth} />}
          offset={0}
          isAnimationActive={false}
        />
        <Line
          name="Net profit"
          dataKey="amount"
          type="linear"
          stroke="var(--homepage-chart-line)"
          strokeWidth={1.5}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function NetProfitCard({ profit, showSensitiveData }) {
  return (
    <DashboardCard title="Net Profit or Loss" actions={profitActions}>
      <div className={styles.comparison}>
        <span className={styles.profitAmount}>
          <DashboardMoney amount={profit.current} visible={showSensitiveData} />
        </span>
        <span className={styles.previousAmount}>
          <DashboardMoney
            amount={profit.previous}
            visible={showSensitiveData}
          />
          {' previous period'}
        </span>
      </div>
      <div className={styles.chart}>
        {showSensitiveData ? (
          <NetProfitChart history={profit.history} />
        ) : (
          <HiddenDashboardChart height={chartHeight} />
        )}
      </div>
    </DashboardCard>
  );
}
