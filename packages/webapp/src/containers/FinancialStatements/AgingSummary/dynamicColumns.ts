import type {
  FinancialStatementColumn,
  StatementRow,
} from '../FinancialStatementTable';
import type { ReportColumn } from '../statementColumns';
import { getColumnWidth } from '@/utils';

/** Builds the fixed-width customer or vendor name column. */
function contactNameColumn({
  key,
  label,
  cellIndex = 0,
}: ReportColumn): FinancialStatementColumn {
  return {
    id: key,
    header: label,
    /** Reads the contact name from its report cell. */
    accessorFn: (row) => row.cells[cellIndex]?.value ?? '',
    size: 240,
    meta: {
      bodyCellClassName: `td ${key}`,
      bodyCellInnerClassName: 'cell-inner',
      textAlign: 'left',
      tabularNums: false,
      verticalAlign: 'middle',
    },
  };
}

/** Maps each aging bucket to its own cell, even when the server repeats a key. */
export function agingSummaryDynamicColumns(
  [name, ...amounts]: ReportColumn[],
  rows: StatementRow[],
): FinancialStatementColumn[] {
  if (!name) return [];

  /** Sizes each balance column using its header and displayed amounts. */
  function amountColumn(
    column: ReportColumn,
    index: number,
  ): FinancialStatementColumn {
    const { key, label, cellIndex = index + 1 } = column;
    return {
      id: key === 'aging_period' ? `${key}-${cellIndex}` : key,
      header: label,
      /** Reads the formatted balance at the original report index. */
      accessorFn: (row) => row.cells[cellIndex]?.value ?? '',
      size: getColumnWidth(
        rows,
        `cells[${cellIndex}].value`,
        { minWidth: 120 },
        label,
      ),
      meta: {
        bodyCellClassName: `td ${key}`,
        bodyCellInnerClassName: 'cell-inner',
        textAlign: 'right',
        tabularNums: true,
        verticalAlign: 'middle',
      },
    };
  }

  return [contactNameColumn(name), ...amounts.map(amountColumn)];
}
