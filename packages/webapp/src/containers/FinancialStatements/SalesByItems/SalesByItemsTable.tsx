import { useState } from 'react';
import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useSalesByItemsTableColumns } from './dynamicColumns';
import { useSalesByItemsContext } from './SalesByItemProvider';
import type { ColumnSizingState } from '@tanstack/react-table';
import { FinancialSheet } from '@/components';

interface SalesByItemsTableProps {
  companyName: string;
}

/** Displays sales by items with formatted quantities, amounts and average prices. */
export function SalesByItemsTable({ companyName }: SalesByItemsTableProps) {
  // Sales by items context.
  const { salesByItems } = useSalesByItemsContext();
  const { table, meta } = salesByItems ?? {};

  // Sales by items table columns.
  const columns = useSalesByItemsTableColumns(table);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('sales_by_items')}
      dateText={meta?.formattedDateRange}
    >
      <FinancialStatementTable
        reportId="sales-by-items"
        accountColumn="item_name"
        columns={columns}
        data={table?.rows ?? []}
        numFrozenColumns={1}
        enableColumnResizing
        state={{ columnSizing }}
        onColumnSizingChange={setColumnSizing}
        enableSorting
        enableGhostCells
        enableMultiSort={false}
        noResults={intl.get(
          'there_were_no_sales_during_the_selected_date_range',
        )}
      />
    </FinancialSheet>
  );
}
