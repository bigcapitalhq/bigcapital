import React from 'react';
import { useAccountTransactionsContext } from '../AccountTransactionsProvider';
import type { PendingBankTransactionsListPage } from '@bigcapital/sdk-ts';
import { IntersectionObserver } from '@/components';
import { usePendingBankTransactionsInfinity } from '@/hooks/query/banking';
import { useFlattenInfinityPages } from '@/hooks/utils';

export type PendingTransactionRow = NonNullable<
  PendingBankTransactionsListPage['data']
>[number] & {
  // The API returns the underlying transaction ID, which the SDK omits.
  id: number;
};

export interface PendingTransactionsContextValue {
  pendingTransactions: PendingTransactionRow[];
  isPendingTransactionFetching: boolean;
  isPendingTransactionsLoading: boolean;
}

interface PendingTransactionsBootProps {
  children: React.ReactNode;
}

const PendingTransactionsContext =
  React.createContext<PendingTransactionsContextValue>(
    {} as PendingTransactionsContextValue,
  );

/**
 * Selects the pending transactions once per page update, including their runtime IDs.
 */
function getPendingRows(page: PendingBankTransactionsListPage) {
  return (page.data ?? []) as PendingTransactionRow[];
}

/**
 * Provides the current account's pending transactions.
 */
function PendingTransactionsBoot({ children }: PendingTransactionsBootProps) {
  const { accountId } = useAccountTransactionsContext();

  // Fetches the pending transactions.
  const {
    data: pendingTransactionsPage,
    isFetching: isPendingTransactionFetching,
    isLoading: isPendingTransactionsLoading,
    isSuccess: isPendingTransactionsSuccess,
    hasNextPage: hasPendingTransactionsNextPage,
    fetchNextPage: fetchNextPendingTransactionsPage,
  } = usePendingBankTransactionsInfinity({
    accountId,
    pageSize: 50,
  });
  // Memoize the pending transactions across pages.
  const pendingTransactions = useFlattenInfinityPages(
    isPendingTransactionsSuccess ? pendingTransactionsPage : undefined,
    getPendingRows,
  );
  /**
   * Loads the next page when the end of the pending feed enters the viewport.
   */
  const handleObserverInteract = React.useCallback(() => {
    if (!isPendingTransactionFetching && hasPendingTransactionsNextPage) {
      fetchNextPendingTransactionsPage();
    }
  }, [
    isPendingTransactionFetching,
    hasPendingTransactionsNextPage,
    fetchNextPendingTransactionsPage,
  ]);
  // Provider payload.
  const provider: PendingTransactionsContextValue = {
    pendingTransactions: pendingTransactions ?? [],
    isPendingTransactionFetching,
    isPendingTransactionsLoading,
  };

  return (
    <PendingTransactionsContext.Provider value={provider}>
      {children}
      {hasPendingTransactionsNextPage && (
        <IntersectionObserver onIntersect={handleObserverInteract} />
      )}
    </PendingTransactionsContext.Provider>
  );
}

/**
 * Reads the current pending transactions and loading state.
 */
const usePendingTransactionsContext = () =>
  React.useContext(PendingTransactionsContext);

export { PendingTransactionsBoot, usePendingTransactionsContext };
