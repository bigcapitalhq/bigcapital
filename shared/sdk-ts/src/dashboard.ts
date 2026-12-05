import type { ApiFetcher } from './fetch-utils';
import { paths } from './schema';
import { OpForPath, OpQueryParams, OpResponseBody } from './utils';

export const DASHBOARD_ROUTES = {
  BOOT: '/api/dashboard/boot',
  RECEIVABLES: '/api/dashboard/receivables',
  PAYABLES: '/api/dashboard/payables',
  CASH_FLOW: '/api/dashboard/cash-flow',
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
