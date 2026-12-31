import { useState } from 'react';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { contactBalanceSummaryDynamicColumns } from './dynamicColumns';
import type {
  CustomerBalanceTableResponse,
  VendorBalanceTableResponse,
} from '@bigcapital/sdk-ts';
import type { ColumnSizingState } from '@tanstack/react-table';
import { FinancialSheet } from '@/components';

const balanceColumns = {
  'customers-balance': contactBalanceSummaryDynamicColumns('customer_name'),
  'vendors-balance': contactBalanceSummaryDynamicColumns('vendor_name'),
};

interface ContactBalanceSummaryTableProps {
  reportId: keyof typeof balanceColumns;
  companyName: string;
  sheetType: string;
  report?: CustomerBalanceTableResponse | VendorBalanceTableResponse;
}

/** Displays customer or vendor balances and their total as of the selected date. */
export function ContactBalanceSummaryTable({
  reportId,
  companyName,
  sheetType,
  report,
}: ContactBalanceSummaryTableProps) {
  const { table, meta } = report ?? {};
  // Retrieve the customer or vendor balance summary columns.
  const columns = useStatementColumns(table, balanceColumns[reportId]);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={sheetType}
      dateText={meta?.formattedDateRange ?? meta?.formattedAsDate}
    >
      <FinancialStatementTable
        // Clear stale sorting when the optional percentage column changes.
        key={String(columns.length)}
        reportId={reportId}
        columns={columns}
        data={table?.rows ?? []}
        numFrozenColumns={1}
        enableColumnResizing
        state={{ columnSizing }}
        onColumnSizingChange={setColumnSizing}
        enableSorting
        enableMultiSort={false}
        enableGhostCells
      />
    </FinancialSheet>
  );
}
