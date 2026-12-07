import { Button, Intent, Tooltip } from '@blueprintjs/core';
import { EyeOffIcon, EyeOpenIcon } from '@blueprintjs/icons';
import { startOfMonth, startOfToday, subMonths } from 'date-fns';
import { useState } from 'react';
import { AgingCard } from './AgingCard';
import { BalanceSummaryCard } from './BalanceSummaryCard';
import { BankAccountCard } from './BankAccountCard';
import { CashFlowCard } from './CashFlowCard';
import { DashboardComparisonSelect } from './DashboardComparisonSelect';
import {
  dashboardPeriod,
  payables,
  receivables,
  taskGroups,
} from './dashboardData';
import { DashboardDateRangeButton } from './DashboardDateRangeButton';
import styles from './HomepageContent.module.css';
import { IncomeExpensesCard } from './IncomeExpensesCard';
import { NetProfitCard } from './NetProfitCard';
import { useDashboardBalanceSummaries } from './queries/useDashboardBalanceSummaries';
import { TasksCard } from './TasksCard';
import { AppToaster } from '@/components/AppToaster';
import {
  AbilitySubject,
  CashflowAction,
  PreferencesAbility,
} from '@/constants/abilityOption';
import { useCashflowAccounts } from '@/hooks/query/cashflow-accounts';
import { useSaveSettings, useSettings } from '@/hooks/query/settings';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';
import { useLocalStorage } from '@/hooks/utils/useLocalStorage';

const SHOW_INVOICES_OWED_TO_YOU = false;
const SHOW_BILLS_YOU_OWE = false;
const SHOW_TASKS = false;

const bankAccountSettings = ['primaryBankAccountId', 'secondaryBankAccountId'];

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

function DashboardBankAccountCards({ showSensitiveData }) {
  const ability = useAbilityContext();
  const canViewBankAccounts = ability.can(
    CashflowAction.View,
    AbilitySubject.Cashflow,
  );
  const { data: cashflowAccounts } = useCashflowAccounts(undefined, {
    enabled: canViewBankAccounts,
  });
  const { data: settings, isLoading: isSettingsLoading } = useSettings({
    enabled: canViewBankAccounts,
  });
  const { mutate: saveSettings, isPending: isSaving } = useSaveSettings({
    onError: () =>
      AppToaster.show({
        intent: Intent.DANGER,
        message: 'Could not save the bank account selection. Please try again.',
      }),
  });

  if (!canViewBankAccounts || !cashflowAccounts || isSettingsLoading) {
    return null;
  }

  const canChangeBankAccount = ability.can(
    PreferencesAbility.Mutate,
    AbilitySubject.Preferences,
  );
  const bankAccounts = cashflowAccounts.filter(
    ({ accountType }) => accountType === 'bank',
  );

  return bankAccountSettings.slice(0, bankAccounts.length).map((key, slot) => {
    const account =
      bankAccounts.find(({ id }) => id === settings?.homepage?.[key]) ??
      bankAccounts[slot];

    return (
      <BankAccountCard
        key={key}
        account={account}
        bankAccounts={bankAccounts}
        onAccountChange={
          canChangeBankAccount && settings && !isSaving
            ? (accountId) =>
                saveSettings({
                  options: [{ group: 'homepage', key, value: accountId }],
                })
            : undefined
        }
        showSensitiveData={showSensitiveData}
      />
    );
  });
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
        <DashboardBankAccountCards showSensitiveData={showSensitiveData} />
        <CashFlowCard
          dateRange={dateRange}
          showSensitiveData={showSensitiveData}
        />
        <NetProfitCard
          dateRange={dateRange}
          comparison={comparison}
          showSensitiveData={showSensitiveData}
        />
        <IncomeExpensesCard
          dateRange={dateRange}
          showSensitiveData={showSensitiveData}
        />
        {SHOW_INVOICES_OWED_TO_YOU && (
          <AgingCard
            balance={receivables}
            showSensitiveData={showSensitiveData}
          />
        )}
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
        {SHOW_TASKS && (
          <TasksCard
            groups={taskGroups}
            showSensitiveData={showSensitiveData}
          />
        )}
        {SHOW_BILLS_YOU_OWE && (
          <AgingCard balance={payables} showSensitiveData={showSensitiveData} />
        )}
      </div>
    </main>
  );
}
