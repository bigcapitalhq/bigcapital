import { Button, Tooltip } from '@blueprintjs/core';
import { EyeOffIcon, EyeOpenIcon } from '@blueprintjs/icons';
import { startOfMonth, startOfToday, subMonths } from 'date-fns';
import { useState } from 'react';
import { AgingCard } from './AgingCard';
import { BalanceSummaryCard } from './BalanceSummaryCard';
import { BankAccountCard } from './BankAccountCard';
import { CashFlowCard } from './CashFlowCard';
import { DashboardComparisonSelect } from './DashboardComparisonSelect';
import {
  bankAccounts,
  dashboardPeriod,
  payables,
  receivables,
  taskGroups,
} from './dashboardData';
import { DashboardDateRangeButton } from './DashboardDateRangeButton';
import styles from './HomepageContent.module.css';
import { NetProfitCard } from './NetProfitCard';
import { TasksCard } from './TasksCard';
import { useDashboardBalanceSummaries } from './useDashboardBalanceSummaries';
import { useLocalStorage } from '@/hooks/utils/useLocalStorage';

function DashboardToolbar({
  period,
  dateRange,
  onDateRangeChange,
  comparison,
  onComparisonChange,
  showSensitiveData,
  onShowSensitiveDataChange,
}) {
  return (
    <header className={styles.toolbar}>
      <div className={styles.period}>
        <DashboardDateRangeButton
          range={dateRange}
          onRangeChange={onDateRangeChange}
        />
        <DashboardComparisonSelect
          comparison={comparison}
          onComparisonChange={onComparisonChange}
        />
      </div>
      <div className={styles.toolbarStatus}>
        <Tooltip
          content={
            showSensitiveData ? 'Hide sensitive data' : 'Show sensitive data'
          }
          placement="top"
        >
          <Button
            type="button"
            variant="minimal"
            size="small"
            aria-label="Show sensitive data"
            aria-pressed={showSensitiveData}
            icon={showSensitiveData ? <EyeOpenIcon /> : <EyeOffIcon />}
            onClick={() => onShowSensitiveDataChange(!showSensitiveData)}
          />
        </Tooltip>
        <p className={styles.updatedAt}>{period.lastUpdated}</p>
      </div>
    </header>
  );
}

export function HomepageContent() {
  const [dateRange, setDateRange] = useState(() => {
    const today = startOfToday();
    return [startOfMonth(subMonths(today, 5)), today];
  });
  const [comparison, setComparison] = useState(dashboardPeriod.comparison);
  const [showSensitiveData, setShowSensitiveData] = useLocalStorage(
    'homepage.show_sensitive_data',
    true,
  );
  const balanceSummaries = useDashboardBalanceSummaries();

  return (
    <main className={styles.root} aria-label="Accounting dashboard">
      <DashboardToolbar
        period={dashboardPeriod}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        comparison={comparison}
        onComparisonChange={setComparison}
        showSensitiveData={showSensitiveData}
        onShowSensitiveDataChange={setShowSensitiveData}
      />
      <div className={styles.cards}>
        {bankAccounts.map((account) => (
          <BankAccountCard
            key={account.name}
            account={account}
            showSensitiveData={showSensitiveData}
          />
        ))}
        <CashFlowCard
          dateRange={dateRange}
          showSensitiveData={showSensitiveData}
        />
        <NetProfitCard
          dateRange={dateRange}
          comparison={comparison}
          showSensitiveData={showSensitiveData}
        />
        <AgingCard
          balance={receivables}
          showSensitiveData={showSensitiveData}
        />
        <BalanceSummaryCard
          config={receivables}
          summary={balanceSummaries.receivables}
          showSensitiveData={showSensitiveData}
        />
        <BalanceSummaryCard
          config={payables}
          summary={balanceSummaries.payables}
          showSensitiveData={showSensitiveData}
        />
        <TasksCard groups={taskGroups} showSensitiveData={showSensitiveData} />
        <AgingCard balance={payables} showSensitiveData={showSensitiveData} />
      </div>
    </main>
  );
}
