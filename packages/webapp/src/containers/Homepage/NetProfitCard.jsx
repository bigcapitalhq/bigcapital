import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardCard } from './DashboardCard';
import { chartAxis, chartTick, formatWholeDollars } from './dashboardFormat';
import { DashboardMoney, HiddenDashboardChart } from './DashboardSensitiveData';
import styles from './NetProfitCard.module.css';

const profitActions = [
  {
    label: 'View profit and loss report',
    to: '/financial-reports/profit-loss-sheet',
  },
];
const profitTicks = [0, 75, 150];
const chartMargin = { top: 13, right: 0, bottom: 1, left: 0 };
const chartHeight = 125;

function NetProfitChart({ profit }) {
  const comparison = [
    {
      period: 'Previous period',
      amount: profit.previous,
      fill: 'var(--homepage-previous-period)',
    },
    {
      period: 'Current period',
      amount: profit.current,
      fill: 'var(--homepage-profit-bar)',
    },
  ];

  return (
    <ResponsiveContainer width="100%" height={chartHeight}>
      <BarChart
        data={comparison}
        margin={chartMargin}
        accessibilityLayer={false}
      >
        <CartesianGrid vertical={false} stroke="var(--homepage-chart-grid)" />
        <XAxis
          dataKey="period"
          tick={chartTick}
          tickMargin={10}
          tickLine={false}
          axisLine={chartAxis}
          height={25}
          padding={{ right: 16 }}
        />
        <YAxis
          domain={[0, 150]}
          ticks={profitTicks}
          tickFormatter={formatWholeDollars}
          tick={chartTick}
          tickMargin={9}
          tickLine={false}
          axisLine={false}
          width={42}
        />
        <Bar
          dataKey="amount"
          barSize={42}
          minPointSize={1.5}
          radius={[2, 2, 0, 0]}
          isAnimationActive={false}
        >
          <LabelList
            dataKey="amount"
            position="top"
            offset={5}
            formatter={formatWholeDollars}
            fill="var(--homepage-muted)"
            fontSize={10}
          />
        </Bar>
      </BarChart>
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
          <div aria-hidden="true">
            <NetProfitChart profit={profit} />
          </div>
        ) : (
          <HiddenDashboardChart height={chartHeight} />
        )}
      </div>
    </DashboardCard>
  );
}
