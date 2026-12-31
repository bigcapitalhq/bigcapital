import { isNegativeAmount } from '@bigcapital/utils';
import classNames from 'classnames';
import type {
  BP_RowData,
  BP_TableFeatures,
} from '@bigcapitalhq/blueprintjs-react-table';
import type { Cell } from '@tanstack/react-table';
import { tableRowTypesToClassnames } from '@/utils';

/** Reads the numeric part of a formatted report cell, treating hidden zeroes as zero. */
export function statementAmount(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return 0;

  // The server groups thousands with commas and uses a decimal point.
  // Match from the first digit since currency symbols can contain periods.
  const digits = value.match(/\d[\d,]*(?:\.\d+)?/)?.[0];
  if (!digits) return 0;
  const amount = Number(digits.replace(/,/g, ''));
  return isNegativeAmount(value) ? -amount : amount;
}

/** Preserves row styling and marks negatives only in numeric report columns. */
export function statementCellClassName<TData extends BP_RowData>(
  cell: Cell<BP_TableFeatures, TData, unknown>,
) {
  return classNames(tableRowTypesToClassnames(cell.row), {
    // Transaction references can look like amounts, e.g. a bill numbered "-42".
    'is-negative-amount':
      cell.column.columnDef.meta?.tabularNums &&
      isNegativeAmount(cell.getValue()),
  });
}
