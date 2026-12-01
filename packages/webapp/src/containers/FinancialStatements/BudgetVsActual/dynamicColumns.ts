import * as A from 'fp-ts/Array';
import { pipe } from 'fp-ts/function';
import * as O from 'fp-ts/Option';
import {
  statementAccountColumn,
  statementCellColumn,
  statementColumnGroup,
} from '../statementColumns';
import type { ReportColumn, StatementColumn } from '../statementColumns';
import type { BudgetVsActualTableResponse } from '@bigcapital/sdk-ts';
import { Align } from '@/constants';
import { getColumnWidth } from '@/utils';
import { firstMatch, when } from '@/utils/fp';

type BudgetRow = BudgetVsActualTableResponse['table']['rows'][number];

/** Matches budget, actual and difference values in period and total groups. */
const isMoneyColumn = ({ key }: ReportColumn) =>
  /^(total_)?(budget|actual|difference|difference_percentage)(_|$)/.test(key);

/** Includes child rows when measuring the width of comparison columns. */
const flattenRows = (rows: BudgetRow[]): BudgetRow[] =>
  rows.flatMap((row) => [row, ...flattenRows(row.children ?? [])]);

/** Builds Budget vs Actual columns from the shared header and cell mappers. */
export const budgetVsActualDynamicColumns = (
  columns: ReportColumn[],
  rows: BudgetRow[],
): StatementColumn[] => {
  const allRows = flattenRows(rows);

  /** Matches period headers, the sticky account label and comparison values. */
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
          (column) => ({
            ...statementAccountColumn(column),
            width: 300,
            disableSortBy: true,
          }),
        ),
        when(isMoneyColumn, (column) => {
          const cell = statementCellColumn(column);

          return {
            ...cell,
            id: column.key,
            className: column.key,
            width: getColumnWidth(allRows, cell.accessor, { minWidth: 120 }),
            align: Align.Right,
            disableSortBy: true,
          };
        }),
      ]),
      O.getOrElseW(() => column),
    );

  return pipe(columns, A.map(mapColumn));
};
