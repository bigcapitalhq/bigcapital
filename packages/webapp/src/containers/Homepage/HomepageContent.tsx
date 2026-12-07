import intl from 'react-intl-universal';
import { AgingWidgetCard } from './AgingWidgetCard/AgingWidgetCard';
import { BalanceSummaryWidgetCard } from './BalanceSummaryWidgetCard/BalanceSummaryWidgetCard';
import { CashFlowWidgetCard } from './CashFlowWidgetCard/CashFlowWidgetCard';
import { DashboardBankAccountWidgetCards } from './DashboardBankAccountWidgetCards';
import {
  dashboardPeriod,
  payables,
  receivables,
  taskGroups,
} from './dashboardData';
import { DashboardToolbar } from './DashboardToolbar';
import styles from './HomepageContent.module.css';
import { IncomeExpensesWidgetCard } from './IncomeExpensesWidgetCard/IncomeExpensesWidgetCard';
import { NetProfitWidgetCard } from './NetProfitWidgetCard/NetProfitWidgetCard';
import { useDashboardBalanceSummaries } from './queries/useDashboardBalanceSummaries';
import { TasksWidgetCard } from './TasksWidgetCard/TasksWidgetCard';

const SHOW_INVOICES_OWED_TO_YOU = false;
const SHOW_BILLS_YOU_OWE = false;
const SHOW_TASKS = false;

export function HomepageContent() {
  const balanceSummaries = useDashboardBalanceSummaries();

  return (
    <main className={styles.root} aria-label={intl.get('homepage.title')}>
      <DashboardToolbar
        lastUpdatedMinutes={dashboardPeriod.lastUpdatedMinutes}
      />
      <div className={styles.cards}>
        <DashboardBankAccountWidgetCards />
        <CashFlowWidgetCard />
        <NetProfitWidgetCard />
        <IncomeExpensesWidgetCard />
        {SHOW_INVOICES_OWED_TO_YOU && <AgingWidgetCard balance={receivables} />}
        <BalanceSummaryWidgetCard
          config={receivables}
          summary={balanceSummaries.receivables}
        />
        <BalanceSummaryWidgetCard
          config={payables}
          summary={balanceSummaries.payables}
        />
        {SHOW_TASKS && <TasksWidgetCard groups={taskGroups} />}
        {SHOW_BILLS_YOU_OWE && <AgingWidgetCard balance={payables} />}
      </div>
    </main>
  );
}
