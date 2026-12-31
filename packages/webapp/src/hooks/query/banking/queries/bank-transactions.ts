import {
  excludeBankTransaction,
  excludeBankTransactionsBulk,
  fetchMatchedTransactions,
  matchTransaction,
  uncategorizeTransactionsBulk,
  unexcludeBankTransaction,
  unexcludeBankTransactionsBulk,
  unmatchMatchedTransaction,
} from '@bigcapital/sdk-ts';
import {
  UseMutationOptions,
  UseMutationResult,
  UseQueryOptions,
  UseQueryResult,
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useApiFetcher } from '../../../useRequest';
import { cashflowAccountsKeys } from '../../cashflow-accounts/query-keys';
import { invalidateBankingQueries } from '../invalidate-banking';
import { bankingKeys } from '../query-keys';
import type {
  ExcludeBankTransactionsBulkBody,
  GetMatchedTransactionsQuery,
  MatchTransactionBody,
  MatchedTransactionsResponse,
  UnmatchMatchedTransactionParams,
} from '@bigcapital/sdk-ts';
import type { QueryClient } from '@tanstack/react-query';

/**
 * `dateWindowDays` bounds the candidate search to N days either side of the
 * bank transaction date; zero searches the whole ledger. It isn't in the
 * generated SDK query type yet, hence the local extension.
 */
export type BankTransactionsMatchesQuery = Omit<
  GetMatchedTransactionsQuery,
  'uncategorizedTransactionIds'
> & {
  dateWindowDays?: number;
};

export function useGetBankTransactionsMatches(
  uncategorizedTransactionIds: number[],
  query?: BankTransactionsMatchesQuery,
  options?: UseQueryOptions<MatchedTransactionsResponse, Error>,
): UseQueryResult<MatchedTransactionsResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    // Keeps the current list on screen while a new window is fetched, so the
    // filter control doesn't unmount underneath the user.
    placeholderData: keepPreviousData,
    ...options,
    queryKey: bankingKeys.transactionMatches(
      uncategorizedTransactionIds,
      query,
    ),
    queryFn: () =>
      fetchMatchedTransactions(
        fetcher,
        uncategorizedTransactionIds,
        query as GetMatchedTransactionsQuery,
      ),
  });
}

const onValidateExcludeUncategorizedTransaction = (
  queryClient: QueryClient,
) => {
  invalidateBankingQueries(queryClient);
};

export function useExcludeUncategorizedTransaction(
  options?: UseMutationOptions<void, Error, number>,
): UseMutationResult<void, Error, number> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: (uncategorizedTransactionId: number) =>
      excludeBankTransaction(fetcher, uncategorizedTransactionId),
    onSuccess: () => onValidateExcludeUncategorizedTransaction(queryClient),
  });
}

export function useUnexcludeUncategorizedTransaction(
  options?: UseMutationOptions<void, Error, number>,
): UseMutationResult<void, Error, number> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: (uncategorizedTransactionId: number) =>
      unexcludeBankTransaction(fetcher, uncategorizedTransactionId),
    onSuccess: () => onValidateExcludeUncategorizedTransaction(queryClient),
  });
}

export function useExcludeUncategorizedTransactions(
  options?: UseMutationOptions<void, Error, ExcludeBankTransactionsBulkBody>,
): UseMutationResult<void, Error, ExcludeBankTransactionsBulkBody> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: (value: ExcludeBankTransactionsBulkBody) =>
      excludeBankTransactionsBulk(fetcher, value),
    onSuccess: () => onValidateExcludeUncategorizedTransaction(queryClient),
  });
}

export function useUnexcludeUncategorizedTransactions(
  options?: UseMutationOptions<void, Error, ExcludeBankTransactionsBulkBody>,
): UseMutationResult<void, Error, ExcludeBankTransactionsBulkBody> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: (value: ExcludeBankTransactionsBulkBody) =>
      unexcludeBankTransactionsBulk(fetcher, value),
    onSuccess: () => onValidateExcludeUncategorizedTransaction(queryClient),
  });
}

export function useMatchUncategorizedTransaction(
  props?: UseMutationOptions<void, Error, MatchTransactionBody>,
): UseMutationResult<void, Error, MatchTransactionBody> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (value: MatchTransactionBody) =>
      matchTransaction(fetcher, value),
    onSuccess: () => {
      invalidateBankingQueries(queryClient);
    },
  });
}

/** Mutation variables (UI uses id; API path param is uncategorizedTransactionId). */
type UnmatchUncategorizedTransactionValues = {
  id: UnmatchMatchedTransactionParams['uncategorizedTransactionId'];
};

/**
 * Unlinks a feed transaction and refreshes the register and open cashflow details.
 */
export function useUnmatchMatchedUncategorizedTransaction(
  props?: UseMutationOptions<
    void,
    Error,
    UnmatchUncategorizedTransactionValues
  >,
): UseMutationResult<void, Error, UnmatchUncategorizedTransactionValues> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    /**
     * Sends the source feed ID to the unmatch endpoint.
     */
    mutationFn: ({ id }: UnmatchUncategorizedTransactionValues) =>
      unmatchMatchedTransaction(fetcher, id),
    /**
     * Refreshes the drawer because the matched cashflow remains open after unlinking.
     */
    onSuccess: () => {
      invalidateBankingQueries(queryClient);
      queryClient.invalidateQueries({
        queryKey: cashflowAccountsKeys.transaction().slice(0, 1),
      });
    },
  });
}

export type UncategorizeTransactionsBulkValues = { ids: number[] };

/**
 * Uncategorize the given categorized bank transactions in bulk (via DELETE /api/banking/categorize/bulk).
 */
export function useUncategorizeTransactionsBulkAction(
  options?: UseMutationOptions<void, Error, UncategorizeTransactionsBulkValues>,
): UseMutationResult<void, Error, UncategorizeTransactionsBulkValues> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    mutationFn: (values: UncategorizeTransactionsBulkValues) =>
      uncategorizeTransactionsBulk(fetcher, values.ids),
    onSuccess: (_res, _values) => {
      invalidateBankingQueries(queryClient);
    },
    ...options,
  });
}
