import { useState } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { dynamicColumns } from './dynamicColumns';
import { useInventoryItemDetailsContext } from './InventoryItemDetailsProvider';
import type { ColumnSizingState } from '@tanstack/react-table';
import { FinancialSheet } from '@/components';

interface InventoryItemDetailsTableProps {
  companyName: string;
}

/** Displays inventory transactions and balances grouped by item. */
export function InventoryItemDetailsTable({
  // #ownProps
  companyName,
}: InventoryItemDetailsTableProps) {
  const { inventoryItemDetails } = useInventoryItemDetailsContext();

  // Allow for a missing SDK response while the report loads.
  const { table, meta, query } = inventoryItemDetails ?? {};

  // Retrieve inventory item details columns.
  const columns = useStatementColumns(table, dynamicColumns);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});

  return (
    <InventoryItemDetailsSheet
      companyName={companyName}
      sheetType={intl.get('inventory_item_details')}
      dateText={meta?.formattedDateRange}
      fullWidth
    >
      <FinancialStatementTable
        key={JSON.stringify(query)}
        reportId="inventory-item-details"
        accountColumn="date"
        columns={columns}
        data={table?.rows ?? []}
        initialExpansionDepth={1}
        numFrozenColumns={1}
        enableGhostCells
        enableSorting={false}
        enableColumnResizing
        state={{ columnSizing }}
        onColumnSizingChange={setColumnSizing}
      />
    </InventoryItemDetailsSheet>
  );
}

const InventoryItemDetailsSheet = styled(FinancialSheet)`
  .row_type--ITEM,
  .row_type--OPENING_ENTRY,
  .row_type--CLOSING_ENTRY {
    --bp6-table-dark-cell-text-color: var(--color-light-gray4);
    font-weight: 500;
  }

  .row_type--CLOSING_ENTRY {
    border-top: 1px solid var(--color-datatable-constrant-cell-border);
  }

  .row_type--ITEM.value[data-expanded] .cell-inner {
    visibility: hidden;
  }
`;
