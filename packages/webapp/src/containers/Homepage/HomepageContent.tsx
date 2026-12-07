import { Button, Intent, Tooltip } from '@blueprintjs/core';
import { EyeOffIcon, EyeOpenIcon } from '@blueprintjs/icons';
import { startOfMonth, startOfToday, subMonths } from 'date-fns';
import { useState } from 'react';
import { AgingWidgetCard } from './AgingWidgetCard/AgingWidgetCard';
import { BalanceSummaryWidgetCard } from './BalanceSummaryWidgetCard/BalanceSummaryWidgetCard';
import { BankAccountWidgetCard } from './BankAccountWidgetCard/BankAccountWidgetCard';
import { CashFlowWidgetCard } from './CashFlowWidgetCard/CashFlowWidgetCard';
import { DashboardComparisonSelect } from './DashboardComparisonSelect';
import {
  dashboardPeriod,
  payables,
  receivables,
  taskGroups,
  type DashboardComparison,
} from './dashboardData';
import { DashboardDateRangeButton } from './DashboardDateRangeButton';
import styles from './HomepageContent.module.css';
import { IncomeExpensesWidgetCard } from './IncomeExpensesWidgetCard/IncomeExpensesWidgetCard';
import { NetProfitWidgetCard } from './NetProfitWidgetCard/NetProfitWidgetCard';
import { useDashboardBalanceSummaries } from './queries/useDashboardBalanceSummaries';
import { TasksWidgetCard } from './TasksWidgetCard/TasksWidgetCard';
import type { DashboardDateRange } from './dashboardTypes';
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

const bankAccountSettings = [
  'primaryBankAccountId',
  'secondaryBankAccountId',
] as const;

interface DashboardToolbarProps {
  period: typeof dashboardPeriod;
  dateRange: DashboardDateRange;
  onDateRangeChange: (range: DashboardDateRange) => void;
  comparison: DashboardComparison;
  onComparisonChange: (comparison: DashboardComparison) => void;
  showSensitiveData: boolean;
  onShowSensitiveDataChange: (show: boolean) => void;
}

function DashboardToolbar({
  period,
  dateRange,
  onDateRangeChange,
  comparison,
  onComparisonChange,
  showSensitiveData,
  onShowSensitiveDataChange,
}: DashboardToolbarProps) {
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

function DashboardBankAccountWidgetCards({
  showSensitiveData,
}: {
  showSensitiveData: boolean;
}) {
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
      <BankAccountWidgetCard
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
  const [dateRange, setDateRange] = useState<DashboardDateRange>(() => {
    const today = startOfToday();
    return [startOfMonth(subMonths(today, 5)), today];
  });
  const [comparison, setComparison] = useState<DashboardComparison>(
    dashboardPeriod.comparison,
  );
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
        <DashboardBankAccountWidgetCards
          showSensitiveData={showSensitiveData}
        />
        <CashFlowWidgetCard
          dateRange={dateRange}
          showSensitiveData={showSensitiveData}
        />
        <NetProfitWidgetCard
          dateRange={dateRange}
          comparison={comparison}
          showSensitiveData={showSensitiveData}
        />
        <IncomeExpensesWidgetCard
          dateRange={dateRange}
          showSensitiveData={showSensitiveData}
        />
        {SHOW_INVOICES_OWED_TO_YOU && (
          <AgingWidgetCard
            balance={receivables}
            showSensitiveData={showSensitiveData}
          />
        )}
        <BalanceSummaryWidgetCard
          config={receivables}
          summary={balanceSummaries.receivables}
          showSensitiveData={showSensitiveData}
        />
        <BalanceSummaryWidgetCard
          config={payables}
          summary={balanceSummaries.payables}
          showSensitiveData={showSensitiveData}
        />
        {SHOW_TASKS && (
          <TasksWidgetCard
            groups={taskGroups}
            showSensitiveData={showSensitiveData}
          />
        )}
        {SHOW_BILLS_YOU_OWE && (
          <AgingWidgetCard
            balance={payables}
            showSensitiveData={showSensitiveData}
          />
        )}
      </div>
    </main>
  );
}
