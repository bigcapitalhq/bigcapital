import { useState } from 'react';
import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { usePurchasesByItemsTableColumns } from './dynamicColumns';
import { usePurchaseByItemsContext } from './PurchasesByItemsProvider';
import type { ColumnSizingState } from '@tanstack/react-table';
import { FinancialSheet } from '@/components';

interface PurchasesByItemsTableProps {
  companyName: string;
}

/** Displays purchases by items with formatted quantities, amounts and average costs. */
export function PurchasesByItemsTable({
  companyName,
}: PurchasesByItemsTableProps) {
  // Purchases by items context.
  const { purchaseByItems } = usePurchaseByItemsContext();
  const { table, meta } = purchaseByItems ?? {};

  // Purchases by items table columns.
  const columns = usePurchasesByItemsTableColumns(table);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('purchases_by_items')}
      dateText={meta?.formattedDateRange}
    >
      <FinancialStatementTable
        reportId="purchases-by-items"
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
          'there_were_no_purchases_during_the_selected_date_range',
        )}
      />
    </FinancialSheet>
  );
}
