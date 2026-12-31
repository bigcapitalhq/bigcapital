import * as FA from 'fp-ts/Array';
import * as FF from 'fp-ts/function';
import intl from 'react-intl-universal';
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
import type {
  CustomersBalanceColumnKey,
  VendorsBalanceColumnKey,
} from '@bigcapital/sdk-ts';
import { firstMatch, when } from '@/utils/fp';

type BalanceColumnKey = CustomersBalanceColumnKey & VendorsBalanceColumnKey;

/** Matches a server column shared by the customer and vendor balance summaries. */
const isColumnKey = (key: BalanceColumnKey) => (column: IndexedReportColumn) =>
  column.key === key;

/** Builds the balance summary columns with a contact-specific name header. */
export function contactBalanceSummaryDynamicColumns(
  nameKey: 'customer_name' | 'vendor_name',
) {
  /** Composes the name, total and optional percentage columns in server order. */
  return function dynamicColumns(
    columns: ReportColumn[],
    rows: StatementRow[],
  ): FinancialStatementColumn[] {
    const amountWidth = 170;
    const numericColumn = numericColumnAccessor(rows, amountWidth);

    /** Fills the remaining space on the 600px sheet with the customer or vendor name. */
    function contactNameColumn(): ReportColumnOptions {
      return {
        header: intl.get(nameKey),
        size: Math.max(260, 600 - (columns.length - 1) * amountWidth),
        meta: { textAlign: 'left' },
      };
    }

    const matchColumn = firstMatch([
      when(isColumnKey('name'), contactNameColumn),
      when(isColumnKey('total'), numericColumn),
      when(isColumnKey('percentage_of_column'), numericColumn),
    ]);

    return FF.pipe(columns, FA.mapWithIndex(reportColumnMapper(matchColumn)));
  };
}
