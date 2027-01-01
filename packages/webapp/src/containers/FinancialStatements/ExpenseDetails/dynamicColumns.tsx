import * as A from 'fp-ts/Array';
import { constant, pipe } from 'fp-ts/function';
import styled from 'styled-components';
import { reportColumnMapper } from '../reportColumnMapper';
import {
  handleViewTransactionDetail,
  hasTransactionDrawer,
} from '../utils/transactionDrawer';
import type {
  FinancialStatementColumn,
  StatementRow,
} from '../FinancialStatementTable';
import type {
  IndexedReportColumn,
  ReportColumnOptions,
} from '../reportColumnMapper';
import type { ReportColumn } from '../statementColumns';
import type { ExpenseDetailsColumnKey } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import type { CellContext } from '@tanstack/react-table';
import { ButtonLink } from '@/components/Button/ButtonLink';
import { useDrawerActions } from '@/hooks/state/dashboard';
import { firstMatch, when } from '@/utils/fp';

/** Links transaction labels and numbers only when their source has a detail drawer. */
function TransactionCell({
  row,
  getValue,
}: CellContext<BP_TableFeatures, StatementRow, unknown>) {
  const { openDrawer } = useDrawerActions();
  const value = getValue<string>();
  const { referenceType, referenceId } = row.original.meta ?? {};
  if (
    !value ||
    value === '—' ||
    !referenceId ||
    !referenceType ||
    !hasTransactionDrawer(referenceType)
  ) {
    return value;
  }

  /** Opens the detail drawer for this expense entry's source transaction. */
  const openTransaction = () => {
    handleViewTransactionDetail({ referenceType, referenceId }, openDrawer);
  };

  return (
    <TransactionLink type="button" onClick={openTransaction}>
      {value}
    </TransactionLink>
  );
}

/** Matches a server column by its expense details key. */
const isColumnKey =
  (key: ExpenseDetailsColumnKey) => (column: IndexedReportColumn) =>
    column.key === key;

const matchColumn = firstMatch<IndexedReportColumn, ReportColumnOptions>([
  when(isColumnKey('date'), constant({ size: 130 })),
  when(
    isColumnKey('transactionType'),
    constant({ size: 180, cell: TransactionCell }),
  ),
  when(
    isColumnKey('transactionNumber'),
    constant({ size: 200, cell: TransactionCell }),
  ),
  when(isColumnKey('referenceNumber'), constant({ size: 120 })),
  when(isColumnKey('category'), constant({ size: 185 })),
  when(isColumnKey('paidThrough'), constant({ size: 180 })),
  when(
    isColumnKey('amount'),
    constant({
      size: 150,
      meta: { textAlign: 'right', tabularNums: true },
    }),
  ),
]);

/** Composes the localized expense columns in the order supplied by the server. */
export function dynamicColumns(
  columns: ReportColumn[],
): FinancialStatementColumn[] {
  return pipe(columns, A.mapWithIndex(reportColumnMapper(matchColumn)));
}

const TransactionLink = styled(ButtonLink)`
  padding: 0;
  font: inherit;
  color: inherit;

  &:focus-visible {
    text-decoration: underline;
  }
`;
