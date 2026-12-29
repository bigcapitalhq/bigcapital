import { FINANCIAL_REPORT } from '@/hooks/query/FinancialReports/query-keys';

// Query key constants
export const BUDGETS = 'BUDGETS';
export const BUDGET_VS_ACTUAL = 'BUDGET_VS_ACTUAL';

// Query key factory
export const budgetsKeys = {
  all: () => [BUDGETS] as const,
  list: (query?: Record<string, unknown>) => [BUDGETS, 'list', query] as const,
  detail: (id: number | string) => [BUDGETS, 'detail', id] as const,
  accounts: () => [BUDGETS, 'accounts'] as const,
  /**
   * Keeps budget comparisons in the financial reports cache.
   */
  budgetVsActual: (query?: Record<string, unknown>) =>
    [FINANCIAL_REPORT, BUDGET_VS_ACTUAL, query] as const,
};

// Grouped object for use in components/hooks
export const BudgetsQueryKeys = {
  BUDGETS,
  BUDGET_VS_ACTUAL,
} as const;
