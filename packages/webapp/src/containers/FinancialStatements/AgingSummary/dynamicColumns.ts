import * as A from 'fp-ts/Array';
import { pipe } from 'fp-ts/function';
import type {
  FinancialStatementColumn,
  StatementRow,
} from '../FinancialStatementTable';
import type { ReportColumn } from '../statementColumns';
import { getColumnWidth } from '@/utils';

/** Maps each aging bucket to its own cell, even when the server repeats a key. */
export function agingSummaryDynamicColumns(
  columns: ReportColumn[],
  rows: StatementRow[],
): FinancialStatementColumn[] {
  return pipe(
    columns,
    A.mapWithIndex(
      (index, { key, label, cellIndex = index }): FinancialStatementColumn => {
        const contact = key === 'customer_name' || key === 'vendor_name';
        return {
          id: key === 'aging_period' ? `${key}-${cellIndex}` : key,
          header: label,
          accessorFn: (row) => row.cells[cellIndex]?.value ?? '',
          size: contact
            ? 240
            : getColumnWidth(
                rows,
                `cells[${cellIndex}].value`,
                { minWidth: 120 },
                label,
              ),
          meta: {
            bodyCellClassName: `td ${key}`,
            bodyCellInnerClassName: 'cell-inner',
            textAlign: contact ? 'left' : 'right',
            tabularNums: !contact,
            verticalAlign: 'middle',
          },
        };
      },
    ),
  );
}
