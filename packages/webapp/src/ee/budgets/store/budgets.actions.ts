import type { TableQuery } from '@/store/store.types';
import {
  BUDGETS_TABLE_STATE_RESET,
  BUDGETS_TABLE_STATE_SET,
  BUDGET_VS_ACTUAL,
  DISPLAY_FILTER_DRAWER_TOGGLE,
} from '@/store/types';

export const setBudgetsTableState = (queries: Partial<TableQuery>) => {
  return {
    type: BUDGETS_TABLE_STATE_SET,
    payload: { queries },
  };
};

export const resetBudgetsTableState = () => {
  return {
    type: BUDGETS_TABLE_STATE_RESET,
  };
};

/**
 * Sets or toggles the Budget vs Actual filter drawer.
 */
export function toggleBudgetVsActualFilterDrawer(toggle?: boolean) {
  return {
    type: `${BUDGET_VS_ACTUAL}/${DISPLAY_FILTER_DRAWER_TOGGLE}`,
    payload: { toggle },
  };
}
