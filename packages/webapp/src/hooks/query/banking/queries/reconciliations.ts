import {
  createBankReconciliation,
  deleteBankReconciliation,
  fetchBankReconciliation,
  fetchBankReconciliations,
  finishBankReconciliation,
  undoBankReconciliation,
  updateBankReconciliation,
} from '@bigcapital/sdk-ts';
import {
  UseMutationOptions,
  UseMutationResult,
  UseQueryOptions,
  UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useApiFetcher } from '../../../useRequest';
import { CASHFLOW_ACCOUNT_TRANSACTIONS_INFINITY } from '../../cashflow-accounts/query-keys';
import { financialReportsKeys } from '../../FinancialReports/query-keys';
import { bankingKeys } from '../query-keys';
import type {
  BankReconciliationDetailResponse,
  BankReconciliationResponse,
  BankReconciliationsListResponse,
  CreateBankReconciliationBody,
  CreateBankReconciliationResponse,
  FinishBankReconciliationBody,
  GetBankReconciliationsQuery,
  UndoBankReconciliationBody,
  UpdateBankReconciliationBody,
} from '@bigcapital/sdk-ts';
import type { QueryClient } from '@tanstack/react-query';
import { useAppIntlContext } from '@/components/AppIntlProvider';

export type BankReconciliationsListQuery = Omit<
  GetBankReconciliationsQuery,
  'accountId'
>;

function useBankReconciliationFetcher() {
  const { currentLocale: locale } = useAppIntlContext();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true, locale });

  return { fetcher, locale };
}

const invalidateReconciliation = (
  queryClient: QueryClient,
  accountId?: number,
  reconciliationId?: number,
) => {
  if (accountId) {
    queryClient.invalidateQueries({
      queryKey: bankingKeys.reconciliations(accountId),
    });
  }
  if (reconciliationId) {
    queryClient.invalidateQueries({
      queryKey: bankingKeys.reconciliation(reconciliationId),
    });
  }
};

/**
 * Refreshes the statement, register and report when a reconciliation is finished or undone.
 */
function invalidateReconciliationStatus(
  queryClient: QueryClient,
  { accountId, id }: BankReconciliationResponse,
) {
  invalidateReconciliation(queryClient, accountId, id);
  queryClient.invalidateQueries({
    queryKey: [CASHFLOW_ACCOUNT_TRANSACTIONS_INFINITY, accountId],
  });
  queryClient.invalidateQueries({
    queryKey: financialReportsKeys.reconciliationStatus(),
  });
}

export function useBankReconciliations(
  accountId: number,
  query?: BankReconciliationsListQuery,
  options?: UseQueryOptions<BankReconciliationsListResponse, Error>,
): UseQueryResult<BankReconciliationsListResponse, Error> {
  const { fetcher, locale } = useBankReconciliationFetcher();

  return useQuery({
    ...options,
    queryKey: [...bankingKeys.reconciliations(accountId), query, locale],
    queryFn: () => fetchBankReconciliations(fetcher, { accountId, ...query }),
    enabled: Boolean(accountId),
  });
}

export function useBankReconciliation(
  reconciliationId: number | null | undefined,
  options?: UseQueryOptions<BankReconciliationDetailResponse, Error>,
): UseQueryResult<BankReconciliationDetailResponse, Error> {
  const { fetcher, locale } = useBankReconciliationFetcher();

  return useQuery({
    ...options,
    queryKey: [
      ...bankingKeys.reconciliation(reconciliationId ?? undefined),
      locale,
    ],
    queryFn: () => fetchBankReconciliation(fetcher, reconciliationId as number),
    enabled: Boolean(reconciliationId),
  });
}

export function useCreateBankReconciliation(
  options?: UseMutationOptions<
    CreateBankReconciliationResponse,
    Error,
    CreateBankReconciliationBody
  >,
): UseMutationResult<
  CreateBankReconciliationResponse,
  Error,
  CreateBankReconciliationBody
> {
  const queryClient = useQueryClient();
  const { fetcher } = useBankReconciliationFetcher();

  return useMutation({
    ...options,
    mutationFn: (body) => createBankReconciliation(fetcher, body),
    onSuccess: (data, variables, context, mutation) => {
      invalidateReconciliation(queryClient, variables.accountId, data.id);
      options?.onSuccess?.(data, variables, context, mutation);
    },
  });
}

export function useUpdateBankReconciliation(
  options?: UseMutationOptions<
    BankReconciliationDetailResponse,
    Error,
    { id: number; body: UpdateBankReconciliationBody }
  >,
): UseMutationResult<
  BankReconciliationDetailResponse,
  Error,
  { id: number; body: UpdateBankReconciliationBody }
> {
  const queryClient = useQueryClient();
  const { fetcher } = useBankReconciliationFetcher();

  return useMutation({
    ...options,
    mutationFn: ({ id, body }) => updateBankReconciliation(fetcher, id, body),
    onSuccess: (data, variables, context, mutation) => {
      invalidateReconciliation(
        queryClient,
        data.reconciliation.accountId,
        data.reconciliation.id,
      );
      options?.onSuccess?.(data, variables, context, mutation);
    },
  });
}

export function useFinishBankReconciliation(
  options?: UseMutationOptions<
    BankReconciliationDetailResponse,
    Error,
    { id: number; body: FinishBankReconciliationBody }
  >,
): UseMutationResult<
  BankReconciliationDetailResponse,
  Error,
  { id: number; body: FinishBankReconciliationBody }
> {
  const queryClient = useQueryClient();
  const { fetcher } = useBankReconciliationFetcher();

  return useMutation({
    ...options,
    mutationFn: ({ id, body }) => finishBankReconciliation(fetcher, id, body),
    onSuccess: (data, variables, context, mutation) => {
      invalidateReconciliationStatus(queryClient, data.reconciliation);
      options?.onSuccess?.(data, variables, context, mutation);
    },
  });
}

export function useUndoBankReconciliation(
  options?: UseMutationOptions<
    BankReconciliationDetailResponse,
    Error,
    { id: number; body: UndoBankReconciliationBody }
  >,
): UseMutationResult<
  BankReconciliationDetailResponse,
  Error,
  { id: number; body: UndoBankReconciliationBody }
> {
  const queryClient = useQueryClient();
  const { fetcher } = useBankReconciliationFetcher();

  return useMutation({
    ...options,
    mutationFn: ({ id, body }) => undoBankReconciliation(fetcher, id, body),
    onSuccess: (data, variables, context, mutation) => {
      invalidateReconciliationStatus(queryClient, data.reconciliation);
      options?.onSuccess?.(data, variables, context, mutation);
    },
  });
}

export function useDeleteBankReconciliation(
  options?: UseMutationOptions<void, Error, number>,
): UseMutationResult<void, Error, number> {
  const queryClient = useQueryClient();
  const { fetcher } = useBankReconciliationFetcher();

  return useMutation({
    ...options,
    mutationFn: (id) => deleteBankReconciliation(fetcher, id),
    onSuccess: (data, id, context, mutation) => {
      queryClient.invalidateQueries({
        queryKey: bankingKeys.reconciliations(),
      });
      queryClient.invalidateQueries({
        queryKey: bankingKeys.reconciliation(id),
      });
      options?.onSuccess?.(data, id, context, mutation);
    },
  });
}
