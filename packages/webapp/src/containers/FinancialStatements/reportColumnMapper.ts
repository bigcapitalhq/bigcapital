import * as FF from 'fp-ts/function';
import * as FO from 'fp-ts/Option';
import type {
  FinancialStatementColumn,
  StatementRow,
} from './FinancialStatementTable';
import type { ReportColumn } from './statementColumns';
import { getColumnWidth } from '@/utils';

export type IndexedReportColumn = ReportColumn & { cellIndex: number };
export type ReportColumnOptions = Pick<
  FinancialStatementColumn,
  'header' | 'size' | 'meta' | 'sortFn' | 'cell'
>;
type ColumnMatcher = (
  column: IndexedReportColumn,
) => FO.Option<ReportColumnOptions>;

/** Reserves the first column for the item name on item reports. */
export function itemNameColumnAccessor(): ReportColumnOptions {
  return { size: 300, meta: { textAlign: 'left' } };
}

/** Creates the numeric column accessor for a report's formatted rows. */
export function numericColumnAccessor(rows: StatementRow[], minWidth = 170) {
  /** Sizes quantities and amounts from their original cells and header labels. */
  return function numericColumn({
    cellIndex,
    label,
  }: IndexedReportColumn): ReportColumnOptions {
    return {
      size: getColumnWidth(
        rows,
        `cells[${cellIndex}].value`,
        { magicSpacing: 11, minWidth },
        label,
      ),
      meta: { textAlign: 'right', tabularNums: true },
    };
  };
}

/** Builds the common report column mapper with report-specific matchers. */
export function reportColumnMapper(matchColumn: ColumnMatcher) {
  /** Applies the first matching presentation rule to the indexed server column. */
  return function dynamicColumnMapper(
    index: number,
    column: ReportColumn,
  ): FinancialStatementColumn {
    const cellIndex = column.cellIndex ?? index;
    const options = FF.pipe(
      matchColumn({ ...column, cellIndex }),
      FO.getOrElse(FF.constant<ReportColumnOptions>({})),
    );
    return {
      id: column.key,
      header: column.label,
      /** Reads the displayed value without changing the server's number format. */
      accessorFn: (row) => row.cells[cellIndex]?.value ?? '',
      ...options,
      meta: {
        bodyCellClassName: `td ${column.key}`,
        bodyCellInnerClassName: 'cell-inner',
        verticalAlign: 'middle',
        ...options.meta,
      },
    };
  };
}
