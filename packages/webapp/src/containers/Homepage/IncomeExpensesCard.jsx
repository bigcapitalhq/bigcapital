import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardCard } from './DashboardCard';
import { DashboardChartTooltip } from './DashboardChartTooltip';
import {
  chartAxis,
  chartMargin,
  chartTick,
  createCompactCurrencyFormatter,
  formatChartMonth,
  formatDashboardAmount,
} from './dashboardFormat';
import { DashboardMoney, HiddenDashboardChart } from './DashboardSensitiveData';
import styles from './IncomeExpensesCard.module.css';
import { useDashboardIncomeAndExpenses } from './queries/useDashboardIncomeAndExpenses';

const chartHeight = 125;
const periodDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const tooltipMonth = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const axisDomain = [
  (minimum) => Math.min(0, minimum),
  (maximum) => Math.max(1, maximum),
];
const series = [
  { key: 'income', label: 'Income', color: 'var(--homepage-chart-line)' },
  {
    key: 'expenses',
    label: 'Expenses',
    color: 'var(--expenses-line)',
  },
];

function IncomeExpensesChart({ history, currencyCode, formatAmount }) {
  return (
    <ResponsiveContainer width="100%" height={chartHeight}>
      <LineChart
        aria-label="Monthly income and expenses"
        data={history}
        margin={chartMargin}
      >
        <CartesianGrid vertical={false} stroke="var(--homepage-chart-grid)" />
        <XAxis
          dataKey="date"
          tickFormatter={(date) => formatChartMonth(Date.parse(date))}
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
          tickFormatter={createCompactCurrencyFormatter(currencyCode)}
          tick={chartTick}
          tickMargin={8}
          tickLine={false}
          axisLine={false}
          width={58}
        />
        <Tooltip
          content={
            <DashboardChartTooltip
              formatLabel={(date) => tooltipMonth.format(Date.parse(date))}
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

export function IncomeExpensesCard({ dateRange, showSensitiveData }) {
  const [start, end] = dateRange;
  const result = useDashboardIncomeAndExpenses(start, end);
  const activity = result?.data;
  const formatAmount = (amount) =>
    formatDashboardAmount(amount, activity.currencyCode);

  return (
    <DashboardCard
      className={styles.card}
      title="Income and Expenses"
      subtitle={activity ? periodDate.formatRange(start, end) : undefined}
    >
      {activity ? (
        <>
          <dl className={styles.totals}>
            {series.map(({ key, label, color }) => (
              <div key={key} className={styles.total}>
                <dt className={styles.seriesLabel}>
                  <span
                    aria-hidden="true"
                    className={styles.swatch}
                    style={{ borderColor: color }}
                  />
                  {label}
                </dt>
                <dd>
                  <DashboardMoney
                    amount={activity[key]}
                    format={formatAmount}
                    visible={showSensitiveData}
                  />
                </dd>
              </div>
            ))}
          </dl>
          {showSensitiveData ? (
            <IncomeExpensesChart
              history={activity.history}
              currencyCode={activity.currencyCode}
              formatAmount={formatAmount}
            />
          ) : (
            <HiddenDashboardChart height={chartHeight} />
          )}
        </>
      ) : (
        <p className={styles.status} role="status">
          {result?.isPending
            ? 'Loading income and expenses…'
            : 'Income and expenses unavailable'}
        </p>
      )}
    </DashboardCard>
  );
}
