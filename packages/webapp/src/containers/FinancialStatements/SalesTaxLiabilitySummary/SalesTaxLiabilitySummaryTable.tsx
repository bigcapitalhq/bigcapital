import { useState } from 'react';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { salesTaxLiabilitySummaryDynamicColumns } from './dynamicColumns';
import { useSalesTaxLiabilitySummaryContext } from './SalesTaxLiabilitySummaryBoot';
import type { ColumnSizingState } from '@tanstack/react-table';
import { FinancialSheet } from '@/components';
import { useCurrentOrganizationName } from '@/hooks/query';

/** Displays taxable sales, collected tax and net tax for each tax rate. */
export function SalesTaxLiabilitySummaryTable() {
  const organizationName = useCurrentOrganizationName();
  const { salesTaxLiabilitySummary } = useSalesTaxLiabilitySummaryContext();
  const { table, meta } = salesTaxLiabilitySummary ?? {};

  // Retrieve the sales tax liability summary columns supplied by the server.
  const columns = useStatementColumns(
    table,
    salesTaxLiabilitySummaryDynamicColumns,
  );
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});

  return (
    <FinancialSheet
      companyName={organizationName}
      sheetType={meta?.sheetName ?? 'Sales Tax Liability Summary'}
      dateText={meta?.formattedDateRange}
    >
      <FinancialStatementTable
        reportId="sales-tax-liability"
        accountColumn="taxName"
        columns={columns}
        data={table?.rows ?? []}
        numFrozenColumns={1}
        enableColumnResizing
        state={{ columnSizing }}
        onColumnSizingChange={setColumnSizing}
        enableSorting
        enableGhostCells
        enableMultiSort={false}
      />
    </FinancialSheet>
  );
}
