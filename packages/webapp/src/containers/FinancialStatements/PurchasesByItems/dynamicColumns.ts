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
  PurchasesByItemsColumnKey,
  PurchasesByItemsTableResponse,
} from '@bigcapital/sdk-ts';
import { firstMatch, when } from '@/utils/fp';

type PurchasesByItemsTable = PurchasesByItemsTableResponse['table'];

/** Matches a column by its purchase report key. */
const isColumnKey =
  (key: PurchasesByItemsColumnKey) => (column: IndexedReportColumn) =>
    column.key === key;

/** Composes the purchase report columns in the order supplied by the server. */
export function dynamicColumns(
  rows: PurchasesByItemsTable['rows'],
  columns: PurchasesByItemsTable['columns'],
) {
  const numericColumn = numericColumnAccessor(rows);
  const matchColumn = firstMatch([
    when(isColumnKey('item_name'), itemNameColumnAccessor),
    when(isColumnKey('quantity_purchases'), numericColumn),
    when(isColumnKey('purchase_amount'), numericColumn),
    when(isColumnKey('average_cost'), numericColumn),
  ]);

  return FF.pipe(columns, FA.mapWithIndex(reportColumnMapper(matchColumn)));
}

/** Retrieves the purchases by items sheet columns for the current table. */
export function usePurchasesByItemsTableColumns(
  table: PurchasesByItemsTable | undefined,
) {
  return useMemo(
    () => dynamicColumns(table?.rows ?? [], table?.columns ?? []),
    [table],
  );
}
