import * as FA from 'fp-ts/Array';
import * as FF from 'fp-ts/function';
import {
  itemNameColumnAccessor,
  numericColumnAccessor,
  reportColumnMapper,
} from '../reportColumnMapper';
import type {
  FinancialStatementColumn,
  StatementRow,
} from '../FinancialStatementTable';
import type { IndexedReportColumn } from '../reportColumnMapper';
import type { ReportColumn } from '../statementColumns';
import type { InventoryValuationColumnKey } from '@bigcapital/sdk-ts';
import { firstMatch, when } from '@/utils/fp';

/** Matches a server column by its inventory valuation key. */
const isColumnKey =
  (key: InventoryValuationColumnKey) => (column: IndexedReportColumn) =>
    column.key === key;

/** Composes inventory valuation columns in the order supplied by the server. */
export function dynamicColumns(
  columns: ReportColumn[],
  rows: StatementRow[],
): FinancialStatementColumn[] {
  const numericColumn = numericColumnAccessor(rows);
  const matchColumn = firstMatch([
    when(isColumnKey('item_name'), itemNameColumnAccessor),
    when(isColumnKey('quantity'), numericColumn),
    when(isColumnKey('valuation'), numericColumn),
    when(isColumnKey('average'), numericColumn),
  ]);

  return FF.pipe(columns, FA.mapWithIndex(reportColumnMapper(matchColumn)));
}
