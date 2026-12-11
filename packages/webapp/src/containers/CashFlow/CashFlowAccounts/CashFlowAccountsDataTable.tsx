import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { CashFlowAccountActionsMenu } from './CashFlowAccountActionsMenu';
import { useCashFlowAccountsContext } from './CashFlowAccountsProvider';
import { useCashFlowAccountsTableColumns } from './components';
import type { CashflowAccountRow } from './components';
import { DashboardContentTable, EmptyStatus } from '@/components';
import {
  getDashboardTableProps,
  getRowId,
  onCellDetailClick,
  TABLE_LOADING_OPTIONS,
} from '@/components/Datatable/blueprintTable';
import { TABLES } from '@/constants/tables';
import { useMemorizedColumnsWidths } from '@/hooks';

const EMPTY_ACCOUNTS: CashflowAccountRow[] = [];

export function CashFlowAccountsDataTable() {
  const history = useHistory();
  const [columnSizing, setColumnSizing] = useMemorizedColumnsWidths(
    TABLES.CASHFLOW_ACCOUNTS,
  );
  const { cashflowAccounts = EMPTY_ACCOUNTS, isCashFlowAccountsLoading } =
    useCashFlowAccountsContext();
  const columns = useCashFlowAccountsTableColumns();

  return (
    <DashboardContentTable>
      <BlueprintTable<CashflowAccountRow>
        htmlProps={{ className: 'cashflow-accounts-table' }}
        data={cashflowAccounts}
        columns={columns}
        getRowId={getRowId}
        state={{ columnSizing }}
        onColumnSizingChange={setColumnSizing}
        {...getDashboardTableProps(false)}
        rowHeight={62}
        enableGhostCells
        enableRowHeader={false}
        enableColumnReordering={false}
        enableSorting={false}
        selectionModes={[]}
        loadingOptions={
          isCashFlowAccountsLoading ? TABLE_LOADING_OPTIONS : undefined
        }
        getCellProps={({ row, column }) => ({
          'data-testId':
            column.id === 'name' ? 'cashflow-account-row' : undefined,
          onClick:
            column.id === 'actions'
              ? undefined
              : onCellDetailClick(() =>
                  history.push(
                    `/cashflow-accounts/${row.original.id}/transactions`,
                  ),
                ),
        })}
        enableBodyContextMenu
        bodyContextMenuRenderer={(context) => {
          const row = context.getTargetRow();
          return row && <CashFlowAccountActionsMenu account={row.original} />;
        }}
      />
      {!isCashFlowAccountsLoading && cashflowAccounts.length === 0 && (
        <EmptyStatus title={intl.get('cash_flow.accounts.no_results')} />
      )}
    </DashboardContentTable>
  );
}
