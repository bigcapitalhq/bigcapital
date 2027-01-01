import * as A from 'fp-ts/Array';
import { pipe } from 'fp-ts/function';
import * as O from 'fp-ts/Option';
import type { FinancialStatementColumn } from '@/containers/FinancialStatements/FinancialStatementTable';
import type { ReportColumn } from '@/containers/FinancialStatements/statementColumns';
import type { BudgetVsActualTableResponse } from '@bigcapital/sdk-ts';
import {
  statementAccountColumn,
  statementCellColumn,
  statementColumnGroup,
} from '@/containers/FinancialStatements/statementColumns';
import { firstMatch, when } from '@/utils/fp';

type BudgetRow = BudgetVsActualTableResponse['table']['rows'][number];

/**
 * Matches budget, actual and difference values in period and total groups.
 */
const isMoneyColumn = ({ key }: ReportColumn) =>
  /^(total_)?(budget|actual|difference|difference_percentage)(_|$)/.test(key);

/**
 * Includes child rows when measuring column widths.
 */
const flattenRows = (rows: BudgetRow[]): BudgetRow[] =>
  rows.flatMap((row) => [row, ...flattenRows(row.children ?? [])]);

/**
 * Builds Budget vs Actual columns from the shared header and cell mappers.
 */
export const budgetVsActualDynamicColumns = (
  columns: ReportColumn[],
  rows: BudgetRow[],
): FinancialStatementColumn[] => {
  const allRows = flattenRows(rows);

  /** Measures the full account tree and leaves room for uppercase comparison headers. */
  const valueColumn = (column: ReportColumn, numeric = false) =>
    statementCellColumn(column, allRows, {
      spacing: numeric ? 12 : 10,
      numeric,
    });

  /**
   * Matches period headers, the sticky account label and comparison values.
   */
  const mapColumn = (column: ReportColumn): FinancialStatementColumn =>
    pipe(
      column,
      firstMatch<ReportColumn, FinancialStatementColumn>([
        when(
          (column) => Boolean(column.children?.length),
          (column) => statementColumnGroup(column, mapColumn),
        ),
        when(
          (column) => column.key === 'account',
          (column) => statementAccountColumn(valueColumn(column)),
        ),
        when(isMoneyColumn, (column) => valueColumn(column, true)),
      ]),
      O.getOrElseW(() => valueColumn(column)),
    );

  return pipe(columns, A.map(mapColumn));
};
