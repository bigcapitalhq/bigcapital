import {
  DASHBOARD_ROUTES,
  fetchDashboardCashFlow,
  fetchDashboardIncomeAndExpenses,
  fetchDashboardNetProfit,
  fetchDashboardPayables,
  fetchDashboardReceivables,
} from '@bigcapital/sdk-ts';
import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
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
    queryKey: [DASHBOARD_ROUTES.RECEIVABLES],
    queryFn: () => fetchDashboardReceivables(fetcher),
  });
}

export function useDashboardPayablesQuery(
  options?: DashboardQueryOptions<DashboardBalanceSummaryResponse>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: [DASHBOARD_ROUTES.PAYABLES],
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
    queryKey: [DASHBOARD_ROUTES.CASH_FLOW, query, locale],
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
    queryKey: [DASHBOARD_ROUTES.INCOME_AND_EXPENSES, query],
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
    queryKey: [DASHBOARD_ROUTES.NET_PROFIT, query],
    queryFn: () => fetchDashboardNetProfit(fetcher, query),
  });
}
