import { Tag } from '@blueprintjs/core';
import * as A from 'fp-ts/Array';
import { constant, pipe } from 'fp-ts/function';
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
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import type { CellContext } from '@tanstack/react-table';
import { firstMatch, when } from '@/utils/fp';

/** Shows a localized status badge only for reconciled and unreconciled transactions. */
function StatusCell({
  getValue,
}: CellContext<BP_TableFeatures, StatementRow, unknown>) {
  const value = getValue();
  if (value !== 'R' && value !== 'U') return null;

  const isReconciled = value === 'R';
  const label = intl.get(
    isReconciled
      ? 'report.reconciliation_status.reconciled'
      : 'report.reconciliation_status.unreconciled',
  );

  return (
    <Tag
      minimal
      intent={isReconciled ? 'success' : 'warning'}
      title={label}
      aria-label={label}
    >
      {label}
    </Tag>
  );
}

/** Matches a reconciliation column by its server key. */
const isColumnKey = (key: string) => (column: IndexedReportColumn) =>
  column.key === key;

/** Composes the reconciliation columns in server order, including balances when sizing amounts. */
export function dynamicColumns(
  columns: ReportColumn[],
  rows: StatementRow[],
): FinancialStatementColumn[] {
  const amountColumn = numericColumnAccessor(rows, 130);
  const matchColumn = firstMatch<IndexedReportColumn, ReportColumnOptions>([
    when(isColumnKey('date'), constant({ size: 145 })),
    when(isColumnKey('reference'), constant({ size: 160 })),
    when(isColumnKey('type'), constant({ size: 170 })),
    when(isColumnKey('deposit'), amountColumn),
    when(isColumnKey('withdrawal'), amountColumn),
    when(isColumnKey('status'), constant({ size: 145, cell: StatusCell })),
  ]);

  return pipe(columns, A.mapWithIndex(reportColumnMapper(matchColumn)));
}
