import * as FA from 'fp-ts/Array';
import * as FF from 'fp-ts/function';
import { useMemo } from 'react';
import {
  reportColumnMapper,
  itemNameColumnAccessor,
  numericColumnAccessor,
} from '../reportColumnMapper';
import type { IndexedReportColumn } from '../reportColumnMapper';
import type {
  SalesByItemsColumnKey,
  SalesByItemsTableResponse,
} from '@bigcapital/sdk-ts';
import { firstMatch, when } from '@/utils/fp';

type SalesByItemsTable = SalesByItemsTableResponse['table'];

/** Matches a column by its sales report key. */
const isColumnKey =
  (key: SalesByItemsColumnKey) => (column: IndexedReportColumn) =>
    column.key === key;

/** Composes the sales report columns in the order supplied by the server. */
export function dynamicColumns(
  rows: SalesByItemsTable['rows'],
  columns: SalesByItemsTable['columns'],
) {
  const numericColumn = numericColumnAccessor(rows);
  const matchColumn = firstMatch([
    when(isColumnKey('item_name'), itemNameColumnAccessor),
    when(isColumnKey('sold_quantity'), numericColumn),
    when(isColumnKey('sold_amount'), numericColumn),
    when(isColumnKey('average_price'), numericColumn),
  ]);

  return FF.pipe(columns, FA.mapWithIndex(reportColumnMapper(matchColumn)));
}

/** Retrieves the sales by items sheet columns for the current table. */
export function useSalesByItemsTableColumns(
  table: SalesByItemsTable | undefined,
) {
  return useMemo(
    () => dynamicColumns(table?.rows ?? [], table?.columns ?? []),
    [table],
  );
}
