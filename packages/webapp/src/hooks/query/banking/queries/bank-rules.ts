import {
  createBankRule,
  deleteBankRule,
  editBankRule,
  fetchBankRule,
  fetchBankRules,
  reorderBankRules,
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
import { bankingKeys } from '../query-keys';
import type {
  BankRuleResponse,
  BankRulesListResponse,
  CreateBankRuleBody,
  CreateBankRuleResponse,
  EditBankRuleBody,
  ReorderBankRulesBody,
} from '@bigcapital/sdk-ts';
import type { QueryClient } from '@tanstack/react-query';

const commonInvalidateQueries = (queryClient: QueryClient) => {
  queryClient.invalidateQueries({ queryKey: bankingKeys.rules() });
  queryClient.invalidateQueries({
    queryKey: bankingKeys.recognizedTransactionsInfinity().slice(0, 1),
  });
};

export function useCreateBankRule(
  options?: UseMutationOptions<
    CreateBankRuleResponse,
    Error,
    CreateBankRuleBody
  >,
): UseMutationResult<CreateBankRuleResponse, Error, CreateBankRuleBody> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: (values: CreateBankRuleBody) => createBankRule(fetcher, values),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export function useEditBankRule(
  options?: UseMutationOptions<
    void,
    Error,
    { id: number; value: EditBankRuleBody }
  >,
): UseMutationResult<void, Error, { id: number; value: EditBankRuleBody }> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: ({ id, value }: { id: number; value: EditBankRuleBody }) =>
      editBankRule(fetcher, id, value),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export function useDeleteBankRule(
  options?: UseMutationOptions<void, Error, number>,
): UseMutationResult<void, Error, number> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: (id: number) => deleteBankRule(fetcher, id),
    onSuccess: () => {
      commonInvalidateQueries(queryClient);
      queryClient.invalidateQueries({
        queryKey: bankingKeys.recognizedTransactionsInfinity().slice(0, 1),
      });
    },
  });
}

export function useReorderBankRules(): UseMutationResult<
  void,
  Error,
  ReorderBankRulesBody
> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    mutationFn: (body: ReorderBankRulesBody) => reorderBankRules(fetcher, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: bankingKeys.recognizedTransactionsInfinity().slice(0, 1),
      });
      return queryClient.invalidateQueries({ queryKey: bankingKeys.rules() });
    },
  });
}

export function useBankRules(
  options?: UseQueryOptions<BankRulesListResponse, Error>,
): UseQueryResult<BankRulesListResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: bankingKeys.rules(),
    queryFn: () => fetchBankRules(fetcher),
  });
}

export function useBankRule(
  bankRuleId: number,
  options?: Omit<UseQueryOptions<BankRuleResponse, Error>, 'queryKey'>,
): UseQueryResult<BankRuleResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: bankingKeys.rule(bankRuleId),
    queryFn: () => fetchBankRule(fetcher, bankRuleId),
  });
}
