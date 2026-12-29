import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import { useMemo, useState } from 'react';
import intl from 'react-intl-universal';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import styles from './BudgetEntriesTable.module.scss';
import { BudgetRowAutoFillDialog } from './BudgetRowAutoFillDialog';
import { useBudgetEntriesTableColumns } from './useBudgetEntriesTableColumns';
import type { BudgetPeriod } from './types';
import type { BudgetAccount, BudgetAccountTreeRow } from '@bigcapital/sdk-ts';
import { EmptyStatus } from '@/components';
import { DASHBOARD_ROW_EXPANDER_ICON_PROPS } from '@/components/Datatable/blueprintTable';

interface BudgetEntriesTableProps {
  periods: BudgetPeriod[];
  accountTree: BudgetAccountTreeRow[];
  visibleAccounts: BudgetAccount[];
}

/**
 * Budget entries table.
 */
export function BudgetEntriesTable({
  periods,
  accountTree,
  visibleAccounts,
}: BudgetEntriesTableProps) {
  const [hoveredAccountId, setHoveredAccountId] = useState<number>();
  const [autoFillRow, setAutoFillRow] = useState<BudgetAccountTreeRow>();
  const columns = useBudgetEntriesTableColumns(periods, setAutoFillRow);
  const defaultColumn = useMemo(
    () => ({ meta: { verticalAlign: 'middle' as const } }),
    [],
  );

  if (visibleAccounts.length === 0) {
    return <EmptyStatus title={intl.get('budget.form.no_accounts')} />;
  }

  if (periods.length === 0) {
    return <EmptyStatus title={intl.get('budget.form.select_period')} />;
  }

  return (
    <div className={styles.viewport}>
      <BlueprintTable<BudgetAccountTreeRow>
        columns={columns}
        data={accountTree}
        defaultColumn={defaultColumn}
        getRowId={(row) => row.id}
        getSubRows={(row) => row.children}
        initialExpandedRows
        autoResetExpanded={false}
        rowExpanderButtonProps={(row) => ({
          'aria-label': row.original.name,
        })}
        rowExpanderIconProps={DASHBOARD_ROW_EXPANDER_ICON_PROPS}
        getCellProps={({ row, column }) => {
          const { account } = row.original;
          if (!account) {
            return { className: 'budget-section-cell' };
          }
          return {
            className:
              column.id === 'name' && hoveredAccountId === account.id
                ? styles.hoveredAccountCell
                : undefined,
            onMouseEnter: () => setHoveredAccountId(account.id),
            onMouseLeave: () => setHoveredAccountId(undefined),
          };
        }}
        enableRowHeader={false}
        enableRowVirtualization={true}
        autoHeight
        overscanRowCount={10}
        numFrozenColumns={1}
        enableGhostCells={true}
        rowHeight={35}
        // columnHeaderHeight={36}
      />
      <BudgetRowAutoFillDialog
        row={autoFillRow}
        periods={periods}
        onClose={() => setAutoFillRow(undefined)}
      />
    </div>
  );
}
