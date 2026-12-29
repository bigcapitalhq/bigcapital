import { DASHBOARD_ROUTES } from '@bigcapital/sdk-ts';
import type {
  DashboardCashFlowQuery,
  DashboardIncomeAndExpensesQuery,
  DashboardNetProfitQuery,
} from '@bigcapital/sdk-ts';

// Query key constants
export const DASHBOARD = 'DASHBOARD';

// Query key factory
export const dashboardKeys = {
  all: () => [DASHBOARD] as const,
  receivables: () => [DASHBOARD, DASHBOARD_ROUTES.RECEIVABLES] as const,
  payables: () => [DASHBOARD, DASHBOARD_ROUTES.PAYABLES] as const,
  cashFlow: (query: DashboardCashFlowQuery, locale: string) =>
    [DASHBOARD, DASHBOARD_ROUTES.CASH_FLOW, query, locale] as const,
  incomeAndExpenses: (query: DashboardIncomeAndExpensesQuery) =>
    [DASHBOARD, DASHBOARD_ROUTES.INCOME_AND_EXPENSES, query] as const,
  netProfit: (query: DashboardNetProfitQuery) =>
    [DASHBOARD, DASHBOARD_ROUTES.NET_PROFIT, query] as const,
};
