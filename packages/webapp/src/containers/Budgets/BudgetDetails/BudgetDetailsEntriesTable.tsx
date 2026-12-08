import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import styles from '../BudgetForm/BudgetEntriesTable.module.scss';
import { useBudgetDetailsColumns } from './useBudgetDetailsColumns';
import type { BudgetFormValues, BudgetPeriod } from '../BudgetForm/types';
import type { BudgetAccount, BudgetAccountTreeRow } from '@bigcapital/sdk-ts';
import { EmptyStatus } from '@/components';
import { DASHBOARD_ROW_EXPANDER_ICON_PROPS } from '@/components/Datatable/blueprintTable';

interface BudgetDetailsEntriesTableProps {
  periods: BudgetPeriod[];
  accountTree: BudgetAccountTreeRow[];
  visibleAccounts: BudgetAccount[];
  values: BudgetFormValues;
}

/**
 * Read-only budget details entries table.
 */
export function BudgetDetailsEntriesTable({
  periods,
  accountTree,
  visibleAccounts,
  values,
}: BudgetDetailsEntriesTableProps) {
  const columns = useBudgetDetailsColumns(periods, values, accountTree);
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
        getCellProps={({ row }) =>
          row.original.account
            ? undefined
            : { className: 'budget-section-cell' }
        }
        enableRowHeader={false}
        enableRowVirtualization={true}
        autoHeight
        overscanRowCount={10}
        numFrozenColumns={1}
        enableGhostCells={true}
        rowHeight={35}
      />
    </div>
  );
}
