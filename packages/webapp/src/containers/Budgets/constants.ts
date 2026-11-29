import type { BudgetType } from '@bigcapital/sdk-ts';

export const BUDGET_TYPES = {
  profit_and_loss: { label: 'budget.type.profit_and_loss', tag: 'P/L' },
  balance_sheet: { label: 'budget.type.balance_sheet', tag: 'BS' },
} satisfies Record<BudgetType, { label: string; tag: string }>;
