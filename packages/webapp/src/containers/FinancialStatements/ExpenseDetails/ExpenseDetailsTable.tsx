import * as A from 'fp-ts/Array';
import { pipe } from 'fp-ts/function';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { getReportCellTestId, getReportRowTestId } from '../reportTestIds';
import {
  handleViewTransactionDetail,
  hasTransactionDrawer,
} from '../utils/transactionDrawer';
import type { DataTableColumn } from '@/components/Datatable/types';
import type {
  ExpenseDetailsColumnKey,
  ExpenseDetailsTableResponse,
} from '@bigcapital/sdk-ts';
import type { CellProps } from 'react-table';
import {
  ButtonLink,
  ReportDataTable,
  TableVirtualizedListRows,
} from '@/components';
import { Align, TableStyle } from '@/constants';
import { useDrawerActions } from '@/hooks/state/dashboard';
import { tableRowTypesToClassnames } from '@/utils';

type ReportTable = ExpenseDetailsTableResponse['table'];
type ExpenseRow = ReportTable['rows'][number];

const COLUMN_WIDTHS: Record<ExpenseDetailsColumnKey, number> = {
  date: 130,
  transactionType: 155,
  transactionNumber: 165,
  referenceNumber: 120,
  category: 185,
  paidThrough: 180,
  amount: 150,
};

function TransactionCell({ row, value }: CellProps<ExpenseRow, string>) {
  const { openDrawer } = useDrawerActions();
  const { meta } = row.original;
  if (
    !value ||
    value === '—' ||
    !meta?.referenceId ||
    !hasTransactionDrawer(meta.referenceType)
  ) {
    return <>{value}</>;
  }
  return (
    <TransactionLink
      type="button"
      onClick={() => handleViewTransactionDetail(meta, openDrawer)}
    >
      {value}
    </TransactionLink>
  );
}

export function ExpenseDetailsTable({ table }: { table: ReportTable }) {
  const columns = useMemo(
    () =>
      pipe(
        table.columns,
        A.mapWithIndex((index, column): DataTableColumn<ExpenseRow> => {
          const isAmount = column.key === 'amount';
          const isTransaction =
            column.key === 'transactionNumber' ||
            column.key === 'transactionType';
          return {
            id: column.key,
            Header: column.label,
            accessor: (row) => row.cells[column.cellIndex ?? index]?.value,
            width: COLUMN_WIDTHS[column.key],
            align: isAmount ? Align.Right : undefined,
            money: isAmount,
            textOverview: !isAmount,
            ...(isTransaction ? { Cell: TransactionCell } : {}),
          };
        }),
      ),
    [table.columns],
  );

  return (
    <ExpenseDataTable
      columns={columns}
      data={table.rows}
      rowClassNames={tableRowTypesToClassnames}
      rowTestId={getReportRowTestId('expense-details')}
      cellTestId={getReportCellTestId('expense-details')}
      noResults={intl.get('report.expense_details.empty')}
      disableSortBy
      sticky
      virtualizedRows
      TableRowsRenderer={TableVirtualizedListRows}
      vListrowHeight={28}
      vListOverscanRowCount={2}
      styleName={TableStyle.Constrant}
    />
  );
}

const TransactionLink = styled(ButtonLink)`
  padding: 0;
  font: inherit;
  color: inherit;

  &:focus-visible {
    text-decoration: underline;
  }
`;

const ExpenseDataTable = styled(ReportDataTable)`
  .table .tbody .tr:not(.no-results) .td {
    padding-block: 0.2rem;
  }

  .table .tbody .tr.row_type--TOTAL .td {
    font-weight: 500;
    border-top: 1px solid var(--color-datatable-constrant-cell-border);
    border-bottom: 4px double var(--color-datatable-constrant-cell-border);
  }
`;
