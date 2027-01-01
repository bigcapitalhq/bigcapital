import * as A from 'fp-ts/Array';
import { constant, pipe } from 'fp-ts/function';
import type {
  FinancialStatementColumn,
  StatementRow,
} from '@/containers/FinancialStatements/FinancialStatementTable';
import type {
  IndexedReportColumn,
  ReportColumnOptions,
} from '@/containers/FinancialStatements/reportColumnMapper';
import type { ReportColumn } from '@/containers/FinancialStatements/statementColumns';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import type { CellContext } from '@tanstack/react-table';
import { TextOverviewTooltipCell } from '@/components/DataTableCells/TextOverviewTooltipCell';
import {
  numericColumnAccessor,
  reportColumnMapper,
} from '@/containers/FinancialStatements/reportColumnMapper';
import {
  BatchStatusTag,
  isBatchStatus,
} from '@/ee/batches/components/BatchStatusTag';
import { firstMatch, when } from '@/utils/fp';

type BatchCell = CellContext<BP_TableFeatures, StatementRow, unknown>;

/** Shows the full item name, batch number or reference when hovered. */
function BatchTextCell({ getValue }: BatchCell) {
  const value = getValue<string>();
  return value ? <TextOverviewTooltipCell cell={{ value }} /> : null;
}

/** Renders the batch status tag or falls back to the report's localized label. */
function BatchStatusCell({ row, getValue }: BatchCell) {
  const status = row.original.meta?.status;
  return isBatchStatus(status) ? (
    <BatchStatusTag status={status} />
  ) : (
    getValue<string>()
  );
}

/** Matches a batch details column by its server key. */
const isColumnKey = (key: string) => (column: IndexedReportColumn) =>
  column.key === key;

/** Composes the batch details report table columns in server order. */
export function dynamicColumns(
  columns: ReportColumn[],
  rows: StatementRow[],
): FinancialStatementColumn[] {
  const quantityColumn = numericColumnAccessor(rows, 130);
  const matchColumn = firstMatch<IndexedReportColumn, ReportColumnOptions>([
    when(
      isColumnKey('item_name'),
      constant({ size: 200, cell: BatchTextCell }),
    ),
    when(
      isColumnKey('batch_number'),
      constant({ size: 150, cell: BatchTextCell }),
    ),
    when(
      isColumnKey('batch_ref'),
      constant({ size: 130, cell: BatchTextCell }),
    ),
    when(
      isColumnKey('batch_status'),
      constant({ size: 140, cell: BatchStatusCell }),
    ),
    when(isColumnKey('manufactured_date'), constant({ size: 195 })),
    when(isColumnKey('expiry_date'), constant({ size: 130 })),
    when(isColumnKey('quantity_in'), quantityColumn),
    when(isColumnKey('quantity_out'), quantityColumn),
    when(isColumnKey('quantity_on_hand'), quantityColumn),
  ]);

  return pipe(columns, A.mapWithIndex(reportColumnMapper(matchColumn)));
}
