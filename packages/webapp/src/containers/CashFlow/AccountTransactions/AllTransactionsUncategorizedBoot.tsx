import * as FF from 'fp-ts/function';
import React from 'react';
import { withBanking } from '../withBanking';
import { useAccountTransactionsContext } from './AccountTransactionsProvider';
import type { UncategorizedTransactionRow } from './UncategorizedTransactions/hooks';
import type { WithBankingProps } from '../withBanking';
import { IntersectionObserver } from '@/components';
import { useAccountUncategorizedTransactionsInfinity } from '@/hooks/query';
import { useFlattenInfinityPages } from '@/hooks/utils';

export interface AccountUncategorizedTransactionsContextValue {
  uncategorizedTransactions: UncategorizedTransactionRow[];
  isUncategorizedTransactionFetching: boolean;
  isUncategorizedTransactionsLoading: boolean;
}

interface AccountUncategorizedTransactionsBootRootProps
  extends Pick<WithBankingProps, 'uncategorizedTransactionsFilter'> {
  children?: React.ReactNode;
}

const AccountUncategorizedTransactionsContext =
  React.createContext<AccountUncategorizedTransactionsContextValue>(
    {} as AccountUncategorizedTransactionsContextValue,
  );

/**
 * Reads the transaction fields omitted from the SDK's list response schema.
 */
function getTransactionRows(page: { data?: unknown[] }) {
  return (page.data ?? []) as UncategorizedTransactionRow[];
}

/**
 * Account un-categorized transactions provider.
 */
function AccountUncategorizedTransactionsBootRoot({
  // #withBanking
  uncategorizedTransactionsFilter,

  // #ownProps
  children,
}: AccountUncategorizedTransactionsBootRootProps) {
  const { accountId } = useAccountTransactionsContext();

  // Fetches the uncategorized transactions.
  const {
    data: uncategorizedTransactionsPage,
    isFetching: isUncategorizedTransactionFetching,
    isLoading: isUncategorizedTransactionsLoading,
    isSuccess: isUncategorizedTransactionsSuccess,
    hasNextPage: hasUncategorizedTransactionsNextPage,
    fetchNextPage: fetchNextUncategorizedTransactionsPage,
  } = useAccountUncategorizedTransactionsInfinity(accountId, {
    pageSize: 50,
    minDate: uncategorizedTransactionsFilter?.fromDate,
    maxDate: uncategorizedTransactionsFilter?.toDate,
  });
  // Memorized the cashflow account transactions.
  const uncategorizedTransactions = useFlattenInfinityPages(
    isUncategorizedTransactionsSuccess
      ? uncategorizedTransactionsPage
      : undefined,
    getTransactionRows,
  );
  // Handle the observer inersection.
  const handleObserverInteract = React.useCallback(() => {
    if (
      !isUncategorizedTransactionFetching &&
      hasUncategorizedTransactionsNextPage
    ) {
      fetchNextUncategorizedTransactionsPage();
    }
  }, [
    isUncategorizedTransactionFetching,
    hasUncategorizedTransactionsNextPage,
    fetchNextUncategorizedTransactionsPage,
  ]);
  // Provider payload.
  const provider: AccountUncategorizedTransactionsContextValue = {
    uncategorizedTransactions: uncategorizedTransactions ?? [],
    isUncategorizedTransactionFetching,
    isUncategorizedTransactionsLoading,
  };

  return (
    <AccountUncategorizedTransactionsContext.Provider value={provider}>
      {children}
      {hasUncategorizedTransactionsNextPage && (
        <IntersectionObserver onIntersect={handleObserverInteract} />
      )}
    </AccountUncategorizedTransactionsContext.Provider>
  );
}

const AccountUncategorizedTransactionsBoot = FF.pipe(
  AccountUncategorizedTransactionsBootRoot,
  withBanking(({ uncategorizedTransactionsFilter }) => ({
    uncategorizedTransactionsFilter,
  })),
);

const useAccountUncategorizedTransactionsContext = () =>
  React.useContext(AccountUncategorizedTransactionsContext);

export {
  AccountUncategorizedTransactionsBoot,
  useAccountUncategorizedTransactionsContext,
};
