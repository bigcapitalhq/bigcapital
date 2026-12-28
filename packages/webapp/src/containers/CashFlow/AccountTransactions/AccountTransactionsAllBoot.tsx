import React from 'react';
import { useAccountTransactionsContext } from './AccountTransactionsProvider';
import type { AccountTransactionRow } from './components';
import type { BankingTransactionsListResponse } from '@bigcapital/sdk-ts';
import { IntersectionObserver } from '@/components';
import { useAccountTransactionsInfinity } from '@/hooks/query';
import { useFlattenInfinityPages } from '@/hooks/utils';

export interface AccountTransactionsAllContextValue {
  cashflowTransactions: AccountTransactionRow[];
  isCashFlowTransactionsFetching: boolean;
  isCashFlowTransactionsLoading: boolean;
}

interface AccountTransactionsAllProviderProps {
  children: React.ReactNode;
}

const AccountTransactionsAllBootContext =
  React.createContext<AccountTransactionsAllContextValue>(
    {} as AccountTransactionsAllContextValue,
  );

/**
 * Reads the register's transactions array, which the SDK exposes as unknown rows.
 */
function getAccountTransactions(page: BankingTransactionsListResponse) {
  return (page.transactions ?? []) as AccountTransactionRow[];
}

/**
 * Supplies all transactions for the current bank account.
 */
function AccountTransactionsAllProvider({
  children,
}: AccountTransactionsAllProviderProps) {
  const { accountId } = useAccountTransactionsContext();

  // Fetch cashflow account transactions list
  const {
    data: cashflowTransactionsPages,
    isFetching: isCashFlowTransactionsFetching,
    isLoading: isCashFlowTransactionsLoading,
    isSuccess: isCashflowTransactionsSuccess,
    fetchNextPage: fetchNextTransactionsPage,
    hasNextPage: hasCashflowTransactionsNextPage,
  } = useAccountTransactionsInfinity(accountId, {
    accountId,
    pageSize: 50,
  });
  // Memorized the cashflow account transactions.
  const cashflowTransactions = useFlattenInfinityPages(
    isCashflowTransactionsSuccess ? cashflowTransactionsPages : undefined,
    getAccountTransactions,
  );
  /**
   * Fetches another page when the end of the register enters the viewport.
   */
  const handleObserverInteract = React.useCallback(() => {
    if (!isCashFlowTransactionsFetching && hasCashflowTransactionsNextPage) {
      fetchNextTransactionsPage();
    }
  }, [
    isCashFlowTransactionsFetching,
    hasCashflowTransactionsNextPage,
    fetchNextTransactionsPage,
  ]);
  // Provider payload.
  const provider: AccountTransactionsAllContextValue = {
    cashflowTransactions: cashflowTransactions ?? [],
    isCashFlowTransactionsFetching,
    isCashFlowTransactionsLoading,
  };

  return (
    <AccountTransactionsAllBootContext.Provider value={provider}>
      {children}
      {hasCashflowTransactionsNextPage && (
        <IntersectionObserver onIntersect={handleObserverInteract} />
      )}
    </AccountTransactionsAllBootContext.Provider>
  );
}

/**
 * Reads the current account's register and loading state.
 */
const useAccountTransactionsAllContext = () =>
  React.useContext(AccountTransactionsAllBootContext);

export { AccountTransactionsAllProvider, useAccountTransactionsAllContext };
