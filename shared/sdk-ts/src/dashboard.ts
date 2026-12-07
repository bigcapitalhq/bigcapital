import type { ApiFetcher } from './fetch-utils';
import { paths } from './schema';
import { OpForPath, OpQueryParams, OpResponseBody } from './utils';

export const DASHBOARD_ROUTES = {
  BOOT: '/api/dashboard/boot',
  RECEIVABLES: '/api/dashboard/receivables',
  PAYABLES: '/api/dashboard/payables',
  CASH_FLOW: '/api/dashboard/cash-flow',
  NET_PROFIT: '/api/dashboard/net-profit',
  INCOME_AND_EXPENSES: '/api/dashboard/income-and-expenses',
} as const satisfies Record<string, keyof paths>;

export type GetDashboardBootMetaResponse = OpResponseBody<
  OpForPath<typeof DASHBOARD_ROUTES.BOOT, 'get'>
>;

export type DashboardBalanceSummaryResponse = OpResponseBody<
  OpForPath<typeof DASHBOARD_ROUTES.RECEIVABLES, 'get'>
>;

type CashFlowOp = OpForPath<typeof DASHBOARD_ROUTES.CASH_FLOW, 'get'>;
export type DashboardCashFlowQuery = OpQueryParams<CashFlowOp>;
export type DashboardCashFlowResponse = OpResponseBody<CashFlowOp>;

type NetProfitOp = OpForPath<typeof DASHBOARD_ROUTES.NET_PROFIT, 'get'>;
export type DashboardNetProfitQuery = OpQueryParams<NetProfitOp>;
export type DashboardNetProfitResponse = OpResponseBody<NetProfitOp>;

type IncomeAndExpensesOp = OpForPath<
  typeof DASHBOARD_ROUTES.INCOME_AND_EXPENSES,
  'get'
>;
export type DashboardIncomeAndExpensesQuery = OpQueryParams<IncomeAndExpensesOp>;
export type DashboardIncomeAndExpensesResponse =
  OpResponseBody<IncomeAndExpensesOp>;

export async function fetchDashboardBootMeta(
  fetcher: ApiFetcher
): Promise<GetDashboardBootMetaResponse> {
  const get = fetcher.path(DASHBOARD_ROUTES.BOOT).method('get').create();
  const { data } = await get({});
  return data;
}

export async function fetchDashboardReceivables(
  fetcher: ApiFetcher
): Promise<DashboardBalanceSummaryResponse> {
  const get = fetcher.path(DASHBOARD_ROUTES.RECEIVABLES).method('get').create();
  const { data } = await get({});
  return data;
}

export async function fetchDashboardPayables(
  fetcher: ApiFetcher
): Promise<DashboardBalanceSummaryResponse> {
  const get = fetcher.path(DASHBOARD_ROUTES.PAYABLES).method('get').create();
  const { data } = await get({});
  return data;
}

export async function fetchDashboardCashFlow(
  fetcher: ApiFetcher,
  query: DashboardCashFlowQuery
): Promise<DashboardCashFlowResponse> {
  const get = fetcher.path(DASHBOARD_ROUTES.CASH_FLOW).method('get').create();
  const { data } = await get(query);
  return data;
}

export async function fetchDashboardNetProfit(
  fetcher: ApiFetcher,
  query: DashboardNetProfitQuery
): Promise<DashboardNetProfitResponse> {
  const get = fetcher.path(DASHBOARD_ROUTES.NET_PROFIT).method('get').create();
  const { data } = await get(query);
  return data;
}

export async function fetchDashboardIncomeAndExpenses(
  fetcher: ApiFetcher,
  query: DashboardIncomeAndExpensesQuery
): Promise<DashboardIncomeAndExpensesResponse> {
  const get = fetcher
    .path(DASHBOARD_ROUTES.INCOME_AND_EXPENSES)
    .method('get')
    .create();
  const { data } = await get(query);
  return data;
}
