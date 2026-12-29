import { statementSubtotalPdfCss } from '@/modules/FinancialStatements/common/statementPdfStyles';

export enum BUDGET_VS_ACTUAL_ROW_TYPE {
  ACCOUNT = 'ACCOUNT',
  SECTION = 'SECTION',
  TOTAL = 'TOTAL',
}

// ----------------------------------------
// # Budget vs actual.
// ----------------------------------------
export const BUDGET_VS_ACTUAL_COLUMN_KEYS = {
  ACCOUNT: 'account',
  BUDGET: 'budget',
  ACTUAL: 'actual',
  DIFFERENCE: 'difference',
  DIFFERENCE_PERCENTAGE: 'difference_percentage',
  TOTAL: 'total',
  TOTAL_BUDGET: 'total_budget',
  TOTAL_ACTUAL: 'total_actual',
  TOTAL_DIFFERENCE: 'total_difference',
  TOTAL_DIFFERENCE_PERCENTAGE: 'total_difference_percentage',
} as const;

export type BudgetVsActualColumnKey =
  (typeof BUDGET_VS_ACTUAL_COLUMN_KEYS)[keyof typeof BUDGET_VS_ACTUAL_COLUMN_KEYS];

export const HtmlTableCustomCss = `
${statementSubtotalPdfCss}
table tr.row-type--section td {
  font-weight: 600;
}
table tr td:not(:first-child) {
  border-left: 1px solid #ececec;
}
table tr td {
  text-align: right;
}
table tr td:first-child {
  text-align: left;
}
table tr:last-child td {
  border-bottom: 1px solid #ececec;
}
`;
