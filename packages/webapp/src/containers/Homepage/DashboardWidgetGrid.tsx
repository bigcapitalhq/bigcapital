import {
  SHOW_BANK_ACCOUNT_CARDS,
  SHOW_BILLS_YOU_OWE,
  SHOW_CASH_FLOW,
  SHOW_INCOME_AND_EXPENSES,
  SHOW_INVOICES_OWED_TO_YOU,
  SHOW_NET_PROFIT,
  SHOW_TASKS,
} from './_constants';
import { AgingWidgetCard } from './AgingWidgetCard/AgingWidgetCard';
import { CashFlowWidgetCard } from './CashFlowWidgetCard/CashFlowWidgetCard';
import { DashboardBalanceSummaryWidgetCards } from './DashboardBalanceSummaryWidgetCards';
import { DashboardBankAccountWidgetCards } from './DashboardBankAccountWidgetCards';
import { payables, receivables, taskGroups } from './dashboardData';
import styles from './DashboardWidgetGrid.module.css';
import { IncomeExpensesWidgetCard } from './IncomeExpensesWidgetCard/IncomeExpensesWidgetCard';
import { NetProfitWidgetCard } from './NetProfitWidgetCard/NetProfitWidgetCard';
import { TasksWidgetCard } from './TasksWidgetCard/TasksWidgetCard';

export function DashboardWidgetGrid() {
  return (
    <div className={styles.grid}>
      {SHOW_BANK_ACCOUNT_CARDS && <DashboardBankAccountWidgetCards />}
      {SHOW_CASH_FLOW && <CashFlowWidgetCard />}
      {SHOW_NET_PROFIT && <NetProfitWidgetCard />}
      {SHOW_INCOME_AND_EXPENSES && <IncomeExpensesWidgetCard />}
      {SHOW_INVOICES_OWED_TO_YOU && <AgingWidgetCard balance={receivables} />}
      <DashboardBalanceSummaryWidgetCards />
      {SHOW_TASKS && <TasksWidgetCard groups={taskGroups} />}
      {SHOW_BILLS_YOU_OWE && <AgingWidgetCard balance={payables} />}
    </div>
  );
}
