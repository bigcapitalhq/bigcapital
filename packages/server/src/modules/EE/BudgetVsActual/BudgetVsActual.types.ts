import type { AccountingBasis } from '@/common/types/AccountingBasis';
import {
  IFinancialSheetCommonMeta,
  INumberFormatQuery,
} from '@/modules/FinancialStatements/types/Report.types';
import { IFinancialTable } from '@/modules/FinancialStatements/types/Table.types';
import type { BUDGET_VS_ACTUAL_ROW_TYPE } from './constants';

export type BudgetVsActualDisplayColumnsBy = 'month' | 'quarter' | 'year';

export interface IBudgetVsActualQuery {
  budgetId: number;
  fromDate: Date | string;
  toDate: Date | string;
  displayColumnsBy: BudgetVsActualDisplayColumnsBy;
  numberFormat: INumberFormatQuery;
  basis?: AccountingBasis;
  branchesIds?: number[];
  budgetAccounts?: boolean;
  noneTransactions?: boolean;

  /**
   * Whether the difference amount column is displayed.
   */
  showDifference: boolean;

  /**
   * Whether the difference percentage column is displayed.
   */
  showDifferencePercentage: boolean;
}

export interface IBudgetVsActualPeriod {
  key: string;
  label: string;
  fromDate: Date | string;
  toDate: Date | string;
}

export interface IBudgetVsActualCell {
  budget: number;
  formattedBudget: string;

  actual: number;
  formattedActual: string;

  difference: number;
  formattedDifference: string;

  differencePercentage: number | null;
  formattedDifferencePercentage: string;
}

export interface IBudgetVsActualAccountRow {
  accountId: number;
  accountCode: string;
  accountName: string;
  accountType: string;
  cells: IBudgetVsActualCell[];
  total: IBudgetVsActualCell;
}

export interface IBudgetVsActualTotals {
  periods: IBudgetVsActualCell[];
  total: IBudgetVsActualCell;
}

export interface IBudgetVsActualStatementRow {
  id: string;
  name: string;
  nodeType: BUDGET_VS_ACTUAL_ROW_TYPE;
  accountId?: number;
  cells: IBudgetVsActualCell[];
  total: IBudgetVsActualCell;
  children?: IBudgetVsActualStatementRow[];
}

export interface IBudgetVsActualActualNode {
  id: number | string;
  name: string;
  nodeType: string;
  total: { amount: number };
  horizontalTotals?: { total: { amount: number } }[];
  children?: IBudgetVsActualActualNode[];
}

export interface IBudgetVsActualSourceStatement {
  rows: IBudgetVsActualActualNode[];
  transactionAccountIds?: ReadonlySet<number>;
}

export interface IBudgetVsActualAccountAmounts {
  periods: number[];
  total: number;
}

export interface IBudgetVsActualReportData {
  periods: IBudgetVsActualPeriod[];
  accounts: IBudgetVsActualAccountRow[];
  totals: IBudgetVsActualTotals;
  rows?: IBudgetVsActualStatementRow[];
}

export interface IBudgetVsActualMeta extends IFinancialSheetCommonMeta {
  budgetId: number;
  budgetName: string;
  formattedFromDate: string;
  formattedToDate: string;
  formattedDateRange: string;
}

export interface IBudgetVsActualTable extends IFinancialTable {
  query: IBudgetVsActualQuery;
  meta: IBudgetVsActualMeta;
}

export interface IBudgetVsActualResponse {
  data: IBudgetVsActualReportData;
  query: IBudgetVsActualQuery;
  meta: IBudgetVsActualMeta;
}
