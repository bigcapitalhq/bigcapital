import * as FA from 'fp-ts/Array';
import * as FF from 'fp-ts/function';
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
import type { SalesTaxLiabilityColumnKey } from '@bigcapital/sdk-ts';
import { firstMatch, when } from '@/utils/fp';

/** Matches a server column by its sales tax liability key. */
const isColumnKey =
  (key: SalesTaxLiabilityColumnKey) => (column: IndexedReportColumn) =>
    column.key === key;

/** Reserves room for the tax name and its rate in the frozen column. */
function taxNameAccessor(): ReportColumnOptions {
  return { size: 300, meta: { textAlign: 'left' } };
}

/** Composes the tax name, percentage and amount columns in server order. */
export function salesTaxLiabilitySummaryDynamicColumns(
  columns: ReportColumn[],
  rows: StatementRow[],
): FinancialStatementColumn[] {
  const numericColumn = numericColumnAccessor(rows);
  const matchColumn = firstMatch([
    when(isColumnKey('taxName'), taxNameAccessor),
    when(isColumnKey('taxPercentage'), numericColumn),
    when(isColumnKey('taxableAmount'), numericColumn),
    when(isColumnKey('collectedTax'), numericColumn),
    // The taxRate column points to the net taxAmount cell by index.
    when(isColumnKey('taxRate'), numericColumn),
  ]);

  return FF.pipe(columns, FA.mapWithIndex(reportColumnMapper(matchColumn)));
}
