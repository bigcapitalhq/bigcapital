import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import * as FF from 'fp-ts/function';
import React from 'react';
import intl from 'react-intl-universal';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { useAccountsChartContext } from './AccountsChartProvider';
import { ActionsMenu } from './components';
import { stopExpanderPropagation, useAccountsTableColumns } from './utils';
import { withAccounts } from './withAccounts';
import { withAccountsTableActions } from './withAccountsTableActions';
import type { AccountTableRow } from './components';
import type { WithAccountsProps } from './withAccounts';
import type { WithAccountsTableActionsProps } from './withAccountsTableActions';
import type { WithAlertActionsProps } from '@/containers/Alert/withAlertActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import type { BP_TableProps } from '@bigcapitalhq/blueprintjs-react-table';
import { EmptyStatus, MaterialProgressBar } from '@/components';
import {
  getDashboardTableProps,
  getRowId,
  onCellDetailClick,
  TABLE_LOADING_OPTIONS,
  useTableRowSelection,
} from '@/components/Datatable/blueprintTable';
import { DialogsName } from '@/constants/dialogs';
import { DRAWERS } from '@/constants/drawers';
import { isSmallTableSize, TABLES } from '@/constants/tables';
import { withAlertActions } from '@/containers/Alert/withAlertActions';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { AccountDialogAction } from '@/containers/Dialogs/AccountDialog/utils';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useFilteredRowExpansion, useMemorizedColumnsWidths } from '@/hooks';

interface AccountsDataTableProps
  extends WithAlertActionsProps,
    WithDialogActionsProps,
    WithDrawerActionsProps,
    WithAccountsTableActionsProps,
    Pick<WithAccountsProps, 'accountsSelectedRows'> {}

type AccountsTableProps = BP_TableProps<AccountTableRow>;

const EMPTY_ACCOUNTS: AccountTableRow[] = [];
/**
 * Supplies the children returned for each branch of the chart.
 */
const getSubRows = (account: AccountTableRow) => account.children;
const rowExpanderButtonProps = { onClick: stopExpanderPropagation };

/**
 * Renders the account hierarchy with row selection and account actions.
 */
function AccountsDataTableInner({
  // #withAlertsDialog
  openAlert,

  // #withDialog
  openDialog,

  // #withDrawerActions
  openDrawer,

  // #withAccountsTableActions
  setAccountsSelectedRows,

  // #withAccounts
  accountsSelectedRows,
}: AccountsDataTableProps) {
  const {
    isAccountsLoading,
    isAccountsFetching,
    accounts,
    accountsSettings,
    isFiltered,
  } = useAccountsChartContext();
  const data = accounts ?? EMPTY_ACCOUNTS;
  const isEmpty = !isAccountsLoading && data.length === 0;
  const isSmall = isSmallTableSize(accountsSettings?.tableSize);
  const loadingOptions = isAccountsLoading ? TABLE_LOADING_OPTIONS : undefined;

  const expansion = useFilteredRowExpansion(data, isFiltered);

  const columns = useAccountsTableColumns();
  const [columnSizing, setColumnSizing] = useMemorizedColumnsWidths(
    TABLES.ACCOUNTS,
  );
  const tableState = { columnSizing };
  const { rowSelection, onRowSelectionChange } = useTableRowSelection(
    accountsSelectedRows,
    setAccountsSelectedRows,
  );

  /**
   * Opens the deletion confirmation for the selected account.
   */
  const handleDeleteAccount = (account: AccountTableRow) => {
    openAlert('account-delete', { accountId: account.id });
  };

  /**
   * Opens the activation confirmation for an inactive account.
   */
  const handleActivateAccount = (account: AccountTableRow) => {
    openAlert('account-activate', { accountId: account.id });
  };

  /**
   * Opens the deactivation confirmation for an active account.
   */
  const handleInactivateAccount = (account: AccountTableRow) => {
    openAlert('account-inactivate', { accountId: account.id });
  };

  /**
   * Opens the account form with the selected account's details.
   */
  const handleEditAccount = (account: AccountTableRow) => {
    openDialog(DialogsName.AccountForm, {
      action: AccountDialogAction.Edit,
      accountId: account.id,
    });
  };

  /**
   * Opens the details drawer for the clicked account.
   */
  const handleViewDetailAccount = ({ id }: AccountTableRow) => {
    openDrawer(DRAWERS.ACCOUNT_DETAILS, { accountId: id });
  };

  /**
   * Prefills a new sub-account with its parent's ID and account type.
   */
  const handleNewChildAccount = (account: AccountTableRow) => {
    openDialog(DialogsName.AccountForm, {
      action: AccountDialogAction.NewChild,
      parentAccountId: account.id,
      accountType: account.accountType,
    });
  };
  const payload = {
    onEdit: handleEditAccount,
    onDelete: handleDeleteAccount,
    onActivate: handleActivateAccount,
    onInactivate: handleInactivateAccount,
    onNewChild: handleNewChildAccount,
    onViewDetails: handleViewDetailAccount,
  };

  /**
   * Identifies account cells and opens the correct row at any depth.
   */
  const getCellProps: AccountsTableProps['getCellProps'] = ({
    row,
    column,
  }) => ({
    'data-testId': column.id === 'name' ? 'account-row' : undefined,
    'data-account-id': row.original.id,
    className: row.original.active ? undefined : 'inactive',
    onClick: onCellDetailClick(() => handleViewDetailAccount(row.original)),
  });

  /**
   * Builds the context menu for the account under the pointer.
   */
  const bodyContextMenuRenderer: AccountsTableProps['bodyContextMenuRenderer'] =
    (context) => {
      const row = context.getTargetRow();
      return row && <ActionsMenu account={row.original} payload={payload} />;
    };

  return (
    <>
      {isAccountsFetching && !isAccountsLoading && <MaterialProgressBar />}
      <BlueprintTable<AccountTableRow>
        data={data}
        columns={columns}
        getRowId={getRowId}
        getSubRows={getSubRows}
        autoResetExpanded={false}
        {...expansion}
        rowExpanderButtonProps={rowExpanderButtonProps}
        enableRowHeader={false}
        enableRowVirtualization
        htmlProps={{ className: isSmall ? 'table-size--small' : undefined }}
        {...getDashboardTableProps(isSmall)}
        enableSorting
        state={tableState}
        onColumnSizingChange={setColumnSizing}
        showRowSelectionCheckboxes
        enableSubRowSelection={false}
        rowSelection={rowSelection}
        onRowSelectionChange={onRowSelectionChange}
        getCellProps={getCellProps}
        enableBodyContextMenu={!isAccountsFetching}
        bodyContextMenuRenderer={bodyContextMenuRenderer}
        enableGhostCells
        loadingOptions={loadingOptions}
      />
      {isEmpty && (
        <EmptyStatus title={intl.get('there_is_no_results_in_the_table')} />
      )}
    </>
  );
}

export const AccountsDataTable = FF.pipe(
  AccountsDataTableInner,
  withAccounts(({ accountsSelectedRows }) => ({ accountsSelectedRows })),
  withAccountsTableActions,
  withDialogActions,
  withDrawerActions,
  withAlertActions,
);
