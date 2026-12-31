import { sortFn_alphanumeric } from '@tanstack/react-table';
import { useState } from 'react';
import styled from 'styled-components';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { contactTransactionsDynamicColumns } from './dynamicColumns';
import type { FinancialStatementTableProps } from '../FinancialStatementTable';
import type {
  TransactionsByCustomersTableResponse,
  TransactionsByVendorsTableResponse,
} from '@bigcapital/sdk-ts';
import type { ColumnSizingState } from '@tanstack/react-table';
import { FinancialSheet } from '@/components';

interface ContactTransactionsTableProps {
  reportId: 'customers-transactions' | 'vendors-transactions';
  companyName: string;
  sheetType: string;
  report?:
    | TransactionsByCustomersTableResponse
    | TransactionsByVendorsTableResponse;
}

const defaultColumn: FinancialStatementTableProps['defaultColumn'] = {
  /** Keeps opening and closing balances around the transactions in either sort direction. */
  sortFn(left, right, columnId) {
    if (
      left.depth === 0 ||
      (left.original.rowTypes[0] === 'TRANSACTION' &&
        right.original.rowTypes[0] === 'TRANSACTION')
    ) {
      return sortFn_alphanumeric(left, right, columnId);
    }
    const order = left.index - right.index;
    return left.table.getColumn(columnId)?.getIsSorted() === 'desc'
      ? -order
      : order;
  },
};

/** Shows transactions and balances grouped under each customer or vendor. */
export function ContactTransactionsTable({
  reportId,
  companyName,
  sheetType,
  report,
}: ContactTransactionsTableProps) {
  const { table, meta } = report ?? {};
  // Retrieve the customer or vendor transactions table columns.
  const columns = useStatementColumns(table, contactTransactionsDynamicColumns);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});
  const accountColumn =
    reportId === 'customers-transactions' ? 'customer_name' : 'vendor_name';

  return (
    <TransactionsSheet
      companyName={companyName}
      sheetType={sheetType}
      dateText={meta?.formattedDateRange}
      fullWidth
    >
      <FinancialStatementTable
        key={JSON.stringify(report?.query)}
        reportId={reportId}
        accountColumn={accountColumn}
        columns={columns}
        data={table?.rows ?? []}
        defaultColumn={defaultColumn}
        initialExpansionDepth={1}
        numFrozenColumns={1}
        enableGhostCells
        enableSorting
        enableMultiSort={false}
        enableColumnResizing
        state={{ columnSizing }}
        onColumnSizingChange={setColumnSizing}
      />
    </TransactionsSheet>
  );
}

const TransactionsSheet = styled(FinancialSheet)`
  .expand-all {
    pointer-events: auto;
  }

  .row_type--CUSTOMER.customer_name,
  .row_type--VENDOR.vendor_name,
  .row_type--OPENING_BALANCE,
  .row_type--CLOSING_BALANCE {
    font-weight: 500;
  }

  .row_type--CLOSING_BALANCE {
    border-top: 1px solid var(--color-datatable-constrant-cell-border);
  }

  /* Expanded contacts already show their balance in the final child row. */
  .running_balance:is(.row_type--CUSTOMER, .row_type--VENDOR)[data-expanded]
    .cell-inner {
    visibility: hidden;
  }
`;
