import {
  fetchDashboardCashFlow,
  fetchDashboardIncomeAndExpenses,
  fetchDashboardNetProfit,
  fetchDashboardPayables,
  fetchDashboardReceivables,
} from '@bigcapital/sdk-ts';
import {
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { dashboardKeys } from './query-keys';
import type {
  DashboardBalanceSummaryResponse,
  DashboardCashFlowQuery,
  DashboardCashFlowResponse,
  DashboardIncomeAndExpensesQuery,
  DashboardIncomeAndExpensesResponse,
  DashboardNetProfitQuery,
  DashboardNetProfitResponse,
} from '@bigcapital/sdk-ts';
import { useAppIntlContext } from '@/components/AppIntlProvider';
import { useApiFetcher } from '@/hooks/useRequest';

type DashboardQueryOptions<TData> = Omit<
  UseQueryOptions<TData>,
  'queryKey' | 'queryFn'
>;

export function useDashboardReceivablesQuery(
  options?: DashboardQueryOptions<DashboardBalanceSummaryResponse>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: dashboardKeys.receivables(),
    queryFn: () => fetchDashboardReceivables(fetcher),
  });
}

export function useDashboardPayablesQuery(
  options?: DashboardQueryOptions<DashboardBalanceSummaryResponse>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: dashboardKeys.payables(),
    queryFn: () => fetchDashboardPayables(fetcher),
  });
}

export function useDashboardCashFlowQuery(
  query: DashboardCashFlowQuery,
  options?: DashboardQueryOptions<DashboardCashFlowResponse>,
) {
  const { currentLocale: locale } = useAppIntlContext();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true, locale });

  return useQuery({
    ...options,
    queryKey: dashboardKeys.cashFlow(query, locale),
    queryFn: () => fetchDashboardCashFlow(fetcher, query),
  });
}

export function useDashboardIncomeAndExpensesQuery(
  query: DashboardIncomeAndExpensesQuery,
  options?: DashboardQueryOptions<DashboardIncomeAndExpensesResponse>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: dashboardKeys.incomeAndExpenses(query),
    queryFn: () => fetchDashboardIncomeAndExpenses(fetcher, query),
  });
}

export function useDashboardNetProfitQuery(
  query: DashboardNetProfitQuery,
  options?: DashboardQueryOptions<DashboardNetProfitResponse>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: dashboardKeys.netProfit(query),
    queryFn: () => fetchDashboardNetProfit(fetcher, query),
  });
}

export function useRefreshDashboard() {
  const queryClient = useQueryClient();
  return {
    refresh: () =>
      queryClient.invalidateQueries({ queryKey: dashboardKeys.all() }),
  };
}
