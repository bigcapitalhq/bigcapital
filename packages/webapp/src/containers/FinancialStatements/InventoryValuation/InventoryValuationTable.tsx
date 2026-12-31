import { useState } from 'react';
import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { dynamicColumns } from './dynamicColumns';
import { useInventoryValuationContext } from './InventoryValuationProvider';
import type { ColumnSizingState } from '@tanstack/react-table';
import { FinancialSheet } from '@/components';

interface InventoryValuationTableProps {
  companyName: string;
}

/** Shows quantities, asset values and average costs as of the selected date. */
export function InventoryValuationTable({
  // #ownProps
  companyName,
}: InventoryValuationTableProps) {
  // Inventory valuation context.
  const { inventoryValuation } = useInventoryValuationContext();

  // Allow for a missing SDK response while the report loads.
  const { table, meta } = inventoryValuation ?? {};

  // Inventory valuation table columns.
  const columns = useStatementColumns(table, dynamicColumns);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('inventory_valuation')}
      dateText={meta?.formattedDateRange ?? meta?.formattedAsDate}
    >
      <FinancialStatementTable
        reportId="inventory-valuation"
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
