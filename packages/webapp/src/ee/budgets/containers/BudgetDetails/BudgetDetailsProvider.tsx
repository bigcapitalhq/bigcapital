import React, { createContext } from 'react';
import type { Budget, BudgetAccountsResponse } from '@bigcapital/sdk-ts';
import { DashboardInsider } from '@/components';
import { useBudget, useBudgetAccounts } from '@/hooks/query';

interface BudgetDetailsContextValue {
  budgetId?: number;
  budget: Budget | undefined;
  accountTrees: BudgetAccountsResponse | undefined;
  isLoading: boolean;
}

const BudgetDetailsContext = createContext<
  BudgetDetailsContextValue | undefined
>(undefined);

interface BudgetDetailsProviderProps {
  budgetId?: number;
  children?: React.ReactNode;
}

/**
 * Budget details provider.
 */
function BudgetDetailsProvider({
  budgetId,
  children,
}: BudgetDetailsProviderProps) {
  // Fetches the given budget details.
  const { data: budget, isLoading: isBudgetLoading } = useBudget(budgetId, {
    enabled: !!budgetId,
  });

  // Fetches the budget accounts tree.
  const { data: accountTrees, isLoading: isAccountsLoading } =
    useBudgetAccounts(budgetId);

  const isLoading = isBudgetLoading || isAccountsLoading;

  const provider: BudgetDetailsContextValue = {
    budgetId,
    budget,
    accountTrees,
    isLoading,
  };

  return (
    <BudgetDetailsContext.Provider value={provider}>
      <DashboardInsider loading={isLoading} name={'budget-details'}>
        {children}
      </DashboardInsider>
    </BudgetDetailsContext.Provider>
  );
}

const useBudgetDetailsContext = (): BudgetDetailsContextValue => {
  const ctx = React.useContext(BudgetDetailsContext);
  if (!ctx) {
    throw new Error(
      'useBudgetDetailsContext must be used within a BudgetDetailsProvider',
    );
  }
  return ctx;
};

export { BudgetDetailsProvider, useBudgetDetailsContext };
