import {
  Button,
  Classes,
  NavbarDivider,
  NavbarGroup,
  Intent,
  Alignment,
} from '@blueprintjs/core';
import {
  ArrowsCwIcon,
  FileArrowInIcon,
  FileArrowOutIcon,
  PlusIcon,
  PrinterIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import { isEmpty } from 'lodash';
import React from 'react';
import { useHistory } from 'react-router-dom';
import { useBillsListContext } from './BillsListProvider';
import { useBulkDeleteBillsDialog } from './hooks/use-bulk-delete-bills-dialog';
import { withBills } from './withBills';
import { withBillsActions } from './withBillsActions';
import type { WithBillsProps } from './withBills';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import {
  If,
  Can,
  FormattedMessage as T,
  DashboardActionViewsList,
  DashboardFilterButton,
  AdvancedFilterPopover,
  DashboardRowsHeightButton,
  DashboardActionsBar,
  DashboardSearchButton,
} from '@/components';
import { BillAction, AbilitySubject } from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { useSaveSettings } from '@/hooks/query';
import { useRefreshBills } from '@/hooks/query/bills';
import { useDownloadExportPdf } from '@/hooks/query/FinancialReports/use-export-pdf';

interface WithBillsActionsProps {
  setBillsTableState: (state: Record<string, any>) => void;
}

interface BillActionsBarProps
  extends Pick<WithBillsProps, 'billsSelectedRows'>,
    WithBillsActionsProps,
    WithDialogActionsProps {
  searchKeyword?: string;
  billsConditionsRoles: any[];
}

function BillActionsBar({
  searchKeyword = '',
  setBillsTableState,
  billsConditionsRoles,
  billsSelectedRows,
  openDialog,
}: BillActionsBarProps) {
  const { mutateAsync: saveSettings } = useSaveSettings();

  const history = useHistory();
  const { refresh } = useRefreshBills();

  const { billsViews, fields, billSettings, isBillsFetching } =
    useBillsListContext();
  const billsTableSize = billSettings?.tableSize as string | undefined;

  const { downloadAsync: downloadExportPdf } = useDownloadExportPdf();

  const handleClickNewBill = () => {
    history.push('/bills/new');
  };
  const handleTabChange = (view: { slug?: string } | null) => {
    setBillsTableState({
      viewSlug: view ? view.slug : null,
    });
  };
  const handleRefreshBtnClick = () => {
    refresh();
  };
  const handleTableRowSizeChange = (size: any) => {
    saveSettings({
      options: [{ group: 'bills', key: 'tableSize', value: size }],
    });
  };
  const handleImportBtnClick = () => {
    history.push('/bills/import');
  };
  const handleExportBtnClick = () => {
    openDialog(DialogsName.Export, { resource: 'bill' });
  };
  const handlePrintBtnClick = () => {
    downloadExportPdf({ resource: 'Bill' });
  };
  const { openBulkDeleteDialog, isValidatingBulkDeleteBills } =
    useBulkDeleteBillsDialog();

  const handleBulkDelete = () => {
    openBulkDeleteDialog(billsSelectedRows);
  };

  if (!isEmpty(billsSelectedRows)) {
    return (
      <DashboardActionsBar>
        <NavbarGroup>
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
            onClick={handleBulkDelete}
            disabled={isValidatingBulkDeleteBills}
          />
        </NavbarGroup>
      </DashboardActionsBar>
    );
  }

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <DashboardActionViewsList
          resourceName={'bills'}
          views={billsViews}
          allMenuItem={true}
          allMenuItemText={<T id={'all'} />}
          onChange={handleTabChange}
        />
        <NavbarDivider />
        <Can I={BillAction.Create} a={AbilitySubject.Bill}>
          <Button
            className={Classes.MINIMAL}
            icon={<PlusIcon />}
            text={<T id={'new_bill'} />}
            onClick={handleClickNewBill}
          />
        </Can>
        <AdvancedFilterPopover
          advancedFilterProps={{
            conditions: billsConditionsRoles,
            defaultFieldKey: 'bill_number',
            fields: fields,
            onFilterChange: (filterConditions: any) => {
              setBillsTableState({ filterRoles: filterConditions });
            },
          }}
        >
          <DashboardFilterButton
            conditionsCount={billsConditionsRoles.length}
          />
        </AdvancedFilterPopover>

        <If condition={false}>
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
          />
        </If>
        <NavbarDivider />
        <Button
          className={Classes.MINIMAL}
          icon={<PrinterIcon />}
          text={<T id={'print'} />}
          onClick={handlePrintBtnClick}
        />
        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowInIcon />}
          text={<T id={'import'} />}
          onClick={handleImportBtnClick}
        />
        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowOutIcon />}
          text={<T id={'export'} />}
          onClick={handleExportBtnClick}
        />
        <NavbarDivider />
        <DashboardRowsHeightButton
          initialValue={billsTableSize}
          onChange={handleTableRowSizeChange}
        />
        <NavbarDivider />
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={(searchKeyword) => setBillsTableState({ searchKeyword })}
          isLoading={isBillsFetching}
        />
        <NavbarDivider />
        <Button
          className={Classes.MINIMAL}
          icon={<ArrowsCwIcon size={14} />}
          onClick={handleRefreshBtnClick}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const BillsActionsBar = FF.pipe(
  BillActionsBar,
  withDialogActions,
  withBills(({ billsTableState, billsSelectedRows }) => ({
    searchKeyword: billsTableState.searchKeyword,
    billsConditionsRoles: billsTableState.filterRoles,
    billsSelectedRows,
  })),
  withBillsActions,
);
