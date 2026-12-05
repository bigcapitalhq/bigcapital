import { Button, Tooltip } from '@blueprintjs/core';
import { EyeOffIcon, EyeOpenIcon } from '@blueprintjs/icons';
import { AgingCard } from './AgingCard';
import { BalanceSummaryCard } from './BalanceSummaryCard';
import { BankAccountCard } from './BankAccountCard';
import { CashFlowCard } from './CashFlowCard';
import { DashboardComparisonSelect } from './DashboardComparisonSelect';
import {
  bankAccounts,
  cashFlow,
  dashboardPeriod,
  netProfit,
  payables,
  receivables,
  taskGroups,
} from './dashboardData';
import { DashboardDateRangeButton } from './DashboardDateRangeButton';
import styles from './HomepageContent.module.css';
import { NetProfitCard } from './NetProfitCard';
import { TasksCard } from './TasksCard';
import { useLocalStorage } from '@/hooks/utils/useLocalStorage';

function DashboardToolbar({
  period,
  showSensitiveData,
  onShowSensitiveDataChange,
}) {
  return (
    <header className={styles.toolbar}>
      <div className={styles.period}>
        <DashboardDateRangeButton
          initialStart={period.start}
          initialEnd={period.end}
        />
        <DashboardComparisonSelect initialComparison={period.comparison} />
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
            active={showSensitiveData}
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
  const [showSensitiveData, setShowSensitiveData] = useLocalStorage(
    'homepage.show_sensitive_data',
    true,
  );

  return (
    <main className={styles.root} aria-label="Accounting dashboard">
      <DashboardToolbar
        period={dashboardPeriod}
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
          cashFlow={cashFlow}
          showSensitiveData={showSensitiveData}
        />
        <NetProfitCard
          profit={netProfit}
          showSensitiveData={showSensitiveData}
        />
        <AgingCard
          balance={receivables}
          showSensitiveData={showSensitiveData}
        />
        <BalanceSummaryCard
          balance={receivables}
          showSensitiveData={showSensitiveData}
        />
        <BalanceSummaryCard
          balance={payables}
          showSensitiveData={showSensitiveData}
        />
        <TasksCard groups={taskGroups} showSensitiveData={showSensitiveData} />
        <AgingCard balance={payables} showSensitiveData={showSensitiveData} />
      </div>
    </main>
  );
}
