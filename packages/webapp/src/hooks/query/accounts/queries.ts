import {
  fetchAccounts,
  fetchAccount,
  fetchAccountTypes,
  fetchAccountTransactions,
  createAccount,
  editAccount,
  deleteAccount,
  activateAccount,
  inactivateAccount,
  bulkDeleteAccounts,
  bulkActivateAccounts,
  bulkInactivateAccounts,
  validateBulkDeleteAccounts,
  AccountTypesList,
  AccountTransactionsList,
} from '@bigcapital/sdk-ts';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  UseMutationOptions,
  UseQueryOptions,
} from '@tanstack/react-query';
import { useApiFetcher } from '../../useRequest';
import { cashflowAccountsKeys } from '../cashflow-accounts/query-keys';
import { financialReportsKeys } from '../FinancialReports/query-keys';
import { getNextPageFromPagination } from '../utils/infinite-pagination';
import { accountsKeys } from './query-keys';
import type {
  Account,
  AccountsList,
  CreateAccountBody,
  EditAccountBody,
  GetAccountsQuery,
  ValidateBulkDeleteResponse,
} from '@bigcapital/sdk-ts';
import { budgetsKeys } from '@/ee/budgets/hooks/query/query-keys';

const commonInvalidateQueries = (
  queryClient: ReturnType<typeof useQueryClient>,
) => {
  queryClient.invalidateQueries({ queryKey: accountsKeys.all() });
  queryClient.invalidateQueries({
    queryKey: accountsKeys.transactions(null).slice(0, 1),
  });
  queryClient.invalidateQueries({ queryKey: cashflowAccountsKeys.all() });
  queryClient.invalidateQueries({ queryKey: budgetsKeys.accounts() });
  queryClient.invalidateQueries({ queryKey: financialReportsKeys.all() });
};

export function useAccounts(
  query?: GetAccountsQuery | null,
  props?: Omit<UseQueryOptions<AccountsList>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: accountsKeys.list(query),
    queryFn: () => fetchAccounts(fetcher, query ?? {}),
  });
}

export function useAccount(
  id: number | null | undefined,
  props?: Omit<UseQueryOptions<Account>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: accountsKeys.detail(id),
    queryFn: () => fetchAccount(fetcher, id!),
    enabled: id != null && (props?.enabled ?? true),
  });
}

export function useAccountsTypes(
  props?: Omit<UseQueryOptions<AccountTypesList>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: accountsKeys.types(),
    queryFn: () => fetchAccountTypes(fetcher),
  });
}

export function useCreateAccount(
  props?: UseMutationOptions<void, Error, CreateAccountBody>,
) {
  const client = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: (values: CreateAccountBody) => createAccount(fetcher, values),
    onSuccess: () => commonInvalidateQueries(client),
  });
}

export function useEditAccount(
  props?: UseMutationOptions<void, Error, [number, EditAccountBody]>,
) {
  const client = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: ([id, values]: [number, EditAccountBody]) =>
      editAccount(fetcher, id, values),
    onSuccess: () => commonInvalidateQueries(client),
  });
}

export function useDeleteAccount(
  props?: UseMutationOptions<void, Error, number>,
) {
  const client = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: (id: number) => deleteAccount(fetcher, id),
    onSuccess: () => commonInvalidateQueries(client),
  });
}

export function useActivateAccount(
  props?: UseMutationOptions<void, Error, number>,
) {
  const client = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: (id: number) => activateAccount(fetcher, id),
    onSuccess: () => commonInvalidateQueries(client),
  });
}

export function useInactivateAccount(
  props?: UseMutationOptions<void, Error, number>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: (id: number) => inactivateAccount(fetcher, id),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export function useBulkDeleteAccounts(
  props?: UseMutationOptions<
    void,
    Error,
    { ids: number[]; skipUndeletable?: boolean }
  >,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: ({
      ids,
      skipUndeletable = false,
    }: {
      ids: number[];
      skipUndeletable?: boolean;
    }) => bulkDeleteAccounts(fetcher, { ids, skipUndeletable }),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export function useBulkActivateAccounts(
  props?: UseMutationOptions<void, Error, { ids: number[] }>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: ({ ids }: { ids: number[] }) =>
      bulkActivateAccounts(fetcher, { ids }),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export function useBulkInactivateAccounts(
  props?: UseMutationOptions<void, Error, { ids: number[] }>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: ({ ids }: { ids: number[] }) =>
      bulkInactivateAccounts(fetcher, { ids }),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export function useValidateBulkDeleteAccounts(
  props?: UseMutationOptions<ValidateBulkDeleteResponse, Error, number[]>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useMutation({
    ...props,
    mutationFn: (ids: number[]) => validateBulkDeleteAccounts(fetcher, ids),
  });
}

/** Retrieves an account's recent transactions as a single list. */
export function useAccountTransactions(
  id: number | null | undefined,
  props?: Omit<
    UseQueryOptions<AccountTransactionsList>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: accountsKeys.transactions(id),
    /** Keep the regular query's list result by reading the default page's rows. */
    queryFn: async () => (await fetchAccountTransactions(fetcher, id!)).data,
    enabled: id != null && (props?.enabled ?? true),
  });
}

/** Loads an account's transaction history one numbered page at a time. */
export function useAccountTransactionsInfinityQuery(
  id: number | null | undefined,
  { pageSize = 50 } = {},
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useInfiniteQuery({
    queryKey: accountsKeys.transactionsInfinity(id, pageSize),
    enabled: !!id,
    initialPageParam: 1,
    /** Fetch the requested page with its total and page size. */
    queryFn: ({ pageParam }) =>
      fetchAccountTransactions(fetcher, id!, { page: pageParam, pageSize }),
    getNextPageParam: getNextPageFromPagination,
  });
}

export function useRefreshAccounts() {
  const queryClient = useQueryClient();
  return {
    refresh: () => {
      queryClient.invalidateQueries({ queryKey: accountsKeys.all() });
    },
  };
}
