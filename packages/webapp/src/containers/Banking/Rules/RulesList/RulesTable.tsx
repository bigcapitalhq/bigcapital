import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import * as FF from 'fp-ts/function';
import intl from 'react-intl-universal';
import { BankRulesTableActionsMenu } from './_components';
import { BankRulesLandingEmptyState } from './BankRulesLandingEmptyState';
import { useBankRulesTableColumns } from './hooks';
import { useRulesListBoot } from './RulesListBoot';
import styles from './RulesTable.module.scss';
import type { BankRuleTableRow } from './hooks';
import type { WithAlertActionsProps } from '@/containers/Alert/withAlertActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import {
  DashboardContentTable,
  EmptyStatus,
  MaterialProgressBar,
} from '@/components';
import {
  getDashboardTableProps,
  getRowId,
  TABLE_LOADING_OPTIONS,
} from '@/components/Datatable/blueprintTable';
import { DialogsName } from '@/constants/dialogs';
import { withAlertActions } from '@/containers/Alert/withAlertActions';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';

const EMPTY_ROWS: BankRuleTableRow[] = [];

interface RulesTableProps
  extends WithAlertActionsProps,
    WithDialogActionsProps {}

/**
 * Retrieves the rules table.
 * @returns {React.ReactNode}
 */
function RulesTable({
  // #withAlertActions
  openAlert,

  // #withDialogAction
  openDialog,
}: RulesTableProps) {
  // Invoices table columns.
  const columns = useBankRulesTableColumns();
  const {
    bankRules,
    isSearching,
    isEmptyState,
    isBankRulesLoading,
    isBankRulesFetching,
    canReorderBankRules,
    hasOrderChanges,
    isSavingOrder,
    changeOrder,
  } = useRulesListBoot();
  const showRowHandles =
    canReorderBankRules && !isSearching && (bankRules?.length ?? 0) > 1;

  // Handle edit bank rule.
  const handleDeleteBankRule = ({ id }: BankRuleTableRow) => {
    openAlert('bank-rule-delete', { id });
  };

  // Handle delete bank rule.
  const handleEditBankRule = ({ id }: BankRuleTableRow) => {
    openDialog(DialogsName.BankRuleForm, { bankRuleId: id });
  };

  // Display invoice empty status instead of the table.
  if (isEmptyState) {
    return <BankRulesLandingEmptyState />;
  }

  const payload = {
    onDelete: handleDeleteBankRule,
    onEdit: handleEditBankRule,
  };

  return (
    <DashboardContentTable>
      {isBankRulesFetching && !isBankRulesLoading && <MaterialProgressBar />}
      <BlueprintTable
        htmlProps={{ className: styles.table }}
        columns={columns}
        data={bankRules ?? EMPTY_ROWS}
        getRowId={getRowId}
        enableRowHeader={showRowHandles}
        rowHeaderWidth={30}
        {...getDashboardTableProps(false)}
        enableRowReordering={showRowHandles && !isSavingOrder}
        onRowOrderChange={changeOrder}
        enableSorting={false}
        enableGhostCells
        loadingOptions={isBankRulesLoading ? TABLE_LOADING_OPTIONS : undefined}
        enableBodyContextMenu={!isBankRulesFetching && !hasOrderChanges}
        getCellProps={({ column }) => ({
          'data-testId': column.id === 'name' ? 'bank-rule-row' : undefined,
        })}
        bodyContextMenuRenderer={(context) => {
          const row = context.getTargetRow();
          return (
            row && <BankRulesTableActionsMenu row={row} payload={payload} />
          );
        }}
      />
      {!isBankRulesLoading && bankRules?.length === 0 && (
        <EmptyStatus title={intl.get('there_is_no_results_in_the_table')} />
      )}
    </DashboardContentTable>
  );
}

export const BankRulesTable = FF.pipe(
  RulesTable,
  withDialogActions,
  withAlertActions,
);
