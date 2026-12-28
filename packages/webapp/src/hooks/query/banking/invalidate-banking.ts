import { accountsKeys } from '../accounts/query-keys';
import { cashflowAccountsKeys } from '../cashflow-accounts/query-keys';
import { financialReportsKeys } from '../FinancialReports/query-keys';
import { bankingKeys } from './query-keys';
import type { QueryClient, QueryKey } from '@tanstack/react-query';

const recognitionPrefixes = [
  cashflowAccountsKeys.uncategorizedInfinity().slice(0, 1),
  bankingKeys.summaryMeta().slice(0, 1),
  bankingKeys.recognizedTransactionsInfinity().slice(0, 1),
];

/**
 * Refreshes the transaction lists and tab counts affected by bank rule matches.
 */
export const invalidateBankRecognitionQueries = (queryClient: QueryClient) => {
  for (const queryKey of recognitionPrefixes) {
    // An initial request started before recognition can otherwise win the race.
    void queryClient
      .cancelQueries({ queryKey, fetchStatus: 'fetching' })
      .then(() => queryClient.invalidateQueries({ queryKey }));
  }
};

/**
 * Invalidates every banking / cashflow query by key prefix.
 *
 * The key factories take optional arguments and place them in the key, so
 * calling them bare produces keys with trailing `undefined` slots, e.g.
 * [KEY, undefined]. React Query matches keys element-by-element, and
 * `undefined` never partial-matches a number or an object, so those bare
 * keys invalidate nothing. Slicing to the first element gives a real
 * prefix that matches every account and every filter combination.
 */
export const invalidateBankingQueries = (queryClient: QueryClient) => {
  const prefixes: QueryKey[] = [
    // Cashflow accounts and their transaction lists.
    cashflowAccountsKeys.all(),
    cashflowAccountsKeys.transactions().slice(0, 1),
    cashflowAccountsKeys.transactionsInfinity().slice(0, 1),

    // Banking tabs and the tab count badges.
    ...recognitionPrefixes,
    bankingKeys.excludedTransactionsInfinity().slice(0, 1),
    bankingKeys.pendingTransactionsInfinity().slice(0, 1),
    bankingKeys.pendingTransactions(),

    // Ledger side.
    accountsKeys.all(),
    financialReportsKeys.all(),
  ];

  prefixes.forEach((queryKey) => {
    queryClient.invalidateQueries({ queryKey });
  });
};
