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
import type { InventoryItemDetailsColumnKey } from '@bigcapital/sdk-ts';
import { treeToList } from '@/utils';
import { firstMatch, when } from '@/utils/fp';

/** Matches a column by its inventory item details key. */
const isColumnKey =
  (key: InventoryItemDetailsColumnKey) => (column: IndexedReportColumn) =>
    column.key === key;

/** Shows item names and the dates of their stock movements in the same column. */
function itemNameOrDateColumn({
  label,
}: IndexedReportColumn): ReportColumnOptions {
  return {
    size: 240,
    header: expandableReportHeader(label, intl.get('all_items')),
  };
}

/** Composes the inventory item details columns in the order supplied by the server. */
export function dynamicColumns(
  columns: ReportColumn[],
  rows: StatementRow[],
): FinancialStatementColumn[] {
  // Item rows contain only the name, so measure the nested movements and balances.
  const allRows = treeToList(rows, { idFieldKey: 'cells' });
  const numericColumn = numericColumnAccessor(allRows, 110);
  const matchColumn = firstMatch([
    when(isColumnKey('date'), itemNameOrDateColumn),
    when(isColumnKey('transaction_type'), FF.constant({ size: 180 })),
    when(isColumnKey('transaction_id'), FF.constant({ size: 170 })),
    when(isColumnKey('quantity'), numericColumn),
    when(isColumnKey('rate'), numericColumn),
    when(isColumnKey('total'), numericColumn),
    when(isColumnKey('value'), numericColumn),
    when(isColumnKey('profit_margin'), numericColumn),
    when(isColumnKey('running_quantity'), numericColumn),
    when(isColumnKey('running_value'), numericColumn),
  ]);

  return FF.pipe(columns, FA.mapWithIndex(reportColumnMapper(matchColumn)));
}
