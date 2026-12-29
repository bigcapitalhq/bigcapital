import * as A from 'fp-ts/Array';
import { pipe } from 'fp-ts/function';
import * as O from 'fp-ts/Option';
import type {
  ReportColumn,
  StatementColumn,
} from '@/containers/FinancialStatements/statementColumns';
import type { BudgetVsActualTableResponse } from '@bigcapital/sdk-ts';
import { Align } from '@/constants';
import {
  statementAccountColumn,
  statementCellColumn,
  statementColumnGroup,
} from '@/containers/FinancialStatements/statementColumns';
import { getColumnWidth } from '@/utils';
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
): StatementColumn[] => {
  const allRows = flattenRows(rows);
  const magicSpacing = 10;

  /**
   * Matches period headers, the sticky account label and comparison values.
   */
  const mapColumn = (column: ReportColumn): StatementColumn =>
    pipe(
      column,
      firstMatch<ReportColumn, StatementColumn>([
        when(
          (column) => Boolean(column.children?.length),
          (column) => statementColumnGroup(column, mapColumn),
        ),
        when(
          (column) => column.key === 'account',
          (column) => {
            const cell = statementAccountColumn(column);

            return {
              ...cell,
              width: getColumnWidth(
                allRows,
                cell.accessor,
                { magicSpacing, minWidth: 300 },
                cell.Header,
              ),
              disableSortBy: true,
            };
          },
        ),
        when(isMoneyColumn, (column) => {
          const cell = statementCellColumn(column);

          return {
            ...cell,
            id: column.key,
            className: column.key,
            width: getColumnWidth(
              allRows,
              cell.accessor,
              { magicSpacing, minWidth: 100 },
              cell.Header,
            ),
            align: Align.Right,
            disableSortBy: true,
          };
        }),
      ]),
      O.getOrElseW(() => column),
    );

  return pipe(columns, A.map(mapColumn));
};
