import * as FF from 'fp-ts/function';
import React from 'react';
import { withBanking } from '../../withBanking';
import { useAccountTransactionsContext } from '../AccountTransactionsProvider';
import type { ExcludedTransactionRow } from './_utils';
import type { WithBankingProps } from '../../withBanking';
import type { ExcludedBankTransactionsListPage } from '@bigcapital/sdk-ts';
import { IntersectionObserver } from '@/components';
import { useExcludedBankTransactionsInfinity } from '@/hooks/query/banking';
import { useFlattenInfinityPages } from '@/hooks/utils';

export interface ExcludedBankTransactionsContextValue {
  excludedBankTransactions: ExcludedTransactionRow[];
  isExcludedTransactionsLoading: boolean;
  isExcludedTransactionsFetching: boolean;
}

interface ExcludedBankTransactionsTableBootProps
  extends Pick<WithBankingProps, 'uncategorizedTransactionsFilter'> {
  children: React.ReactNode;
}

const ExcludedTransactionsContext =
  React.createContext<ExcludedBankTransactionsContextValue>(
    {} as ExcludedBankTransactionsContextValue,
  );

/**
 * Selects the excluded transactions with stable row identities between page updates.
 */
function getExcludedRows(page: ExcludedBankTransactionsListPage) {
  return (page.data ?? []) as ExcludedTransactionRow[];
}

/**
 * Account excluded transactions provider.
 */
function ExcludedBankTransactionsTableBootRoot({
  // #withBanking
  uncategorizedTransactionsFilter,

  // #ownProps
  children,
}: ExcludedBankTransactionsTableBootProps) {
  const { accountId } = useAccountTransactionsContext();

  // Fetches the excluded transactions.
  const {
    data: excludedTransactionsPage,
    isFetching: isExcludedTransactionsFetching,
    isLoading: isExcludedTransactionsLoading,
    isSuccess: isExcludedTransactionsSuccess,
    hasNextPage: hasExcludedTransactionsNextPage,
    fetchNextPage: fetchNextExcludedTransactionsPage,
  } = useExcludedBankTransactionsInfinity({
    pageSize: 50,
    accountId,
    minDate: uncategorizedTransactionsFilter?.fromDate || undefined,
    maxDate: uncategorizedTransactionsFilter?.toDate || undefined,
  });
  // Memorized the excluded bank transactions.
  const excludedBankTransactions = useFlattenInfinityPages(
    isExcludedTransactionsSuccess ? excludedTransactionsPage : undefined,
    getExcludedRows,
  );
  // Load the next page when the end of this feed enters the viewport.
  const handleObserverInteract = React.useCallback(() => {
    if (!isExcludedTransactionsFetching && hasExcludedTransactionsNextPage) {
      fetchNextExcludedTransactionsPage();
    }
  }, [
    isExcludedTransactionsFetching,
    hasExcludedTransactionsNextPage,
    fetchNextExcludedTransactionsPage,
  ]);
  // Provider payload.
  const provider: ExcludedBankTransactionsContextValue = {
    excludedBankTransactions: excludedBankTransactions ?? [],
    isExcludedTransactionsFetching,
    isExcludedTransactionsLoading,
  };

  return (
    <ExcludedTransactionsContext.Provider value={provider}>
      {children}
      {hasExcludedTransactionsNextPage && (
        <IntersectionObserver onIntersect={handleObserverInteract} />
      )}
    </ExcludedTransactionsContext.Provider>
  );
}

const ExcludedBankTransactionsTableBoot = FF.pipe(
  ExcludedBankTransactionsTableBootRoot,
  withBanking(({ uncategorizedTransactionsFilter }) => ({
    uncategorizedTransactionsFilter,
  })),
);

const useExcludedTransactionsBoot = () =>
  React.useContext(ExcludedTransactionsContext);

export { ExcludedBankTransactionsTableBoot, useExcludedTransactionsBoot };
