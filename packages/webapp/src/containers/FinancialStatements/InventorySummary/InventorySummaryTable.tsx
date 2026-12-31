import { useState } from 'react';
import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { dynamicColumns } from './dynamicColumns';
import { useInventorySummaryContext } from './InventorySummaryProvider';
import type { ColumnSizingState } from '@tanstack/react-table';
import { FinancialSheet } from '@/components';

interface InventorySummaryTableProps {
  companyName: string;
}

/** Displays opening stock, movements and closing stock for each inventory item. */
export function InventorySummaryTable({
  companyName,
}: InventorySummaryTableProps) {
  // Inventory summary context.
  const { inventorySummary } = useInventorySummaryContext();

  const { table, meta } = inventorySummary ?? {};

  // Inventory summary table columns.
  const columns = useStatementColumns(table, dynamicColumns);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('inventory_summary')}
      dateText={meta?.formattedDateRange}
    >
      <FinancialStatementTable
        reportId="inventory-summary"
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
          'there_were_no_inventory_transactions_during_the_selected_date_range',
        )}
      />
    </FinancialSheet>
  );
}
