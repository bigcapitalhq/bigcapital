import { sortFn_alphanumeric } from '@tanstack/react-table';
import * as FA from 'fp-ts/Array';
import * as FF from 'fp-ts/function';
import intl from 'react-intl-universal';
import { expandableReportHeader } from '../expandableReportHeader';
import {
  numericColumnAccessor,
  reportColumnMapper,
} from '../reportColumnMapper';
import type {
  FinancialStatementColumn,
  StatementRow,
} from '../FinancialStatementTable';
import type {
  IndexedReportColumn,
  ReportColumnOptions,
} from '../reportColumnMapper';
import type { ReportColumn } from '../statementColumns';
import { treeToList } from '@/utils';
import { firstMatch, when } from '@/utils/fp';

/** Matches a column by its transaction report key. */
const isColumnKey = (key: string) => (column: IndexedReportColumn) =>
  column.key === key;

/** Adds the expand-all control to the customer or vendor name header. */
function contactNameColumn({
  label,
}: IndexedReportColumn): ReportColumnOptions {
  return {
    size: 260,
    /** Sorting contacts preserves the order of their dated entries. */
    sortFn(left, right, columnId) {
      return left.depth === 0 ? sortFn_alphanumeric(left, right, columnId) : 0;
    },
    header: expandableReportHeader(label, intl.get('all_transactions')),
  };
}

/** Retrieves customer and vendor transaction columns in the order supplied by the server. */
export function contactTransactionsDynamicColumns(
  columns: ReportColumn[],
  rows: StatementRow[],
): FinancialStatementColumn[] {
  // Include opening balances, transactions and closing balances when sizing amounts.
  const allRows = treeToList(rows, { idFieldKey: 'cells' });
  const amountColumn = numericColumnAccessor(allRows, 110);
  const matchColumn = firstMatch([
    when(isColumnKey('customer_name'), contactNameColumn),
    when(isColumnKey('vendor_name'), contactNameColumn),
    when(isColumnKey('account_name'), FF.constant({ size: 220 })),
    when(isColumnKey('ref_type'), FF.constant({ size: 160 })),
    when(isColumnKey('transaction_type'), FF.constant({ size: 200 })),
    when(isColumnKey('credit'), amountColumn),
    when(isColumnKey('debit'), amountColumn),
    when(isColumnKey('running_balance'), amountColumn),
  ]);

  return FF.pipe(columns, FA.mapWithIndex(reportColumnMapper(matchColumn)));
}
