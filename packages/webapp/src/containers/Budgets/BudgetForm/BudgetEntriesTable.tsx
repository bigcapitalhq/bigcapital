import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import intl from 'react-intl-universal';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import styles from './BudgetEntriesTable.module.scss';
import { useBudgetEntriesTableColumns } from './useBudgetEntriesTableColumns';
import type { BudgetPeriod } from './types';
import type { BudgetAccount, BudgetAccountTreeRow } from '@bigcapital/sdk-ts';
import { EmptyStatus } from '@/components';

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
  const columns = useBudgetEntriesTableColumns(periods);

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
        getRowId={(row) => row.id}
        getSubRows={(row) => row.children}
        initialExpandedRows
        autoResetExpanded={false}
        rowExpanderButtonProps={(row) => ({
          'aria-label': row.original.name,
        })}
        getCellProps={({ row }) =>
          row.original.account
            ? undefined
            : { className: 'budget-section-cell' }
        }
        enableRowHeader={false}
        enableRowVirtualization={true}
        autoHeight
        overscanRowCount={10}
        numFrozenColumns={2}
        enableGhostCells={true}
        rowHeight={35}
        // columnHeaderHeight={36}
      />
    </div>
  );
}
