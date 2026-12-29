import {
  Button,
  Classes,
  NavbarDivider,
  NavbarGroup,
  Intent,
  Alignment,
  Popover,
  Menu,
  MenuItem,
  PopoverInteractionKind,
  Position,
} from '@blueprintjs/core';
import {
  ArrowsCwIcon,
  FileArrowInIcon,
  FileArrowOutIcon,
  GearIcon,
  PlusIcon,
  PrinterIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import { isEmpty } from 'lodash';
import React from 'react';
import { useHistory } from 'react-router-dom';
import { useBulkDeletePaymentReceivesDialog } from './hooks/use-bulk-delete-payment-receives-dialog';
import { usePaymentsReceivedListContext } from './PaymentsReceivedListProvider';
import { withPaymentsReceived } from './withPaymentsReceived';
import { withPaymentsReceivedActions } from './withPaymentsReceivedActions';
import type { WithPaymentsReceivedProps } from './withPaymentsReceived';
import type { WithPaymentsReceivedActionsProps } from './withPaymentsReceivedActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import {
  Can,
  DashboardFilterButton,
  AdvancedFilterPopover,
  FormattedMessage as T,
  DashboardRowsHeightButton,
  DashboardActionViewsList,
  DashboardActionsBar,
  DashboardSearchButton,
} from '@/components';
import {
  PaymentReceiveAction,
  AbilitySubject,
} from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import { DRAWERS } from '@/constants/drawers';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useSaveSettings } from '@/hooks/query';
import { useDownloadExportPdf } from '@/hooks/query/FinancialReports/use-export-pdf';
import { useRefreshPaymentReceive } from '@/hooks/query/payment-receives';

interface PaymentsReceivedActionsBarProps
  extends Pick<WithPaymentsReceivedProps, 'paymentReceivesSelectedRows'>,
    WithPaymentsReceivedActionsProps,
    WithDialogActionsProps,
    WithDrawerActionsProps {
  searchKeyword?: string;
  paymentFilterConditions: any[];
}

function PaymentsReceivedActionsBarInner({
  searchKeyword = '',
  setPaymentReceivesTableState,
  paymentFilterConditions,
  paymentReceivesSelectedRows,
  openDialog,
  openDrawer,
}: PaymentsReceivedActionsBarProps) {
  const { mutateAsync: saveSettings } = useSaveSettings();

  const history = useHistory();

  const {
    paymentReceivesViews,
    fields,
    paymentReceiveSettings,
    isPaymentReceivesFetching,
  } = usePaymentsReceivedListContext();
  const paymentReceivesTableSize = paymentReceiveSettings?.tableSize as
    | string
    | undefined;

  const { downloadAsync: downloadExportPdf } = useDownloadExportPdf();

  const handleClickNewPaymentReceive = () => {
    history.push('/payment-received/new');
  };

  const { refresh } = useRefreshPaymentReceive();

  const handleTabChange = (viewId: { id?: number }) => {
    setPaymentReceivesTableState({ customViewId: viewId.id || null });
  };
  const handleRefreshBtnClick = () => {
    refresh();
  };
  const handleTableRowSizeChange = (size: any) => {
    saveSettings({
      options: [{ group: 'paymentReceives', key: 'tableSize', value: size }],
    });
  };
  const handleImportBtnClick = () => {
    history.push('/payments-received/import');
  };
  const handleExportBtnClick = () => {
    openDialog(DialogsName.Export, { resource: 'payment_receive' });
  };
  const handlePrintBtnClick = () => {
    downloadExportPdf({ resource: 'PaymentReceive' });
  };
  const handleCustomizeBtnClick = () => {
    openDrawer(DRAWERS.BRANDING_TEMPLATES, { resource: 'PaymentReceive' });
  };

  const { openBulkDeleteDialog, isValidatingBulkDeletePaymentReceives } =
    useBulkDeletePaymentReceivesDialog();

  if (!isEmpty(paymentReceivesSelectedRows)) {
    const handleBulkDelete = () => {
      openBulkDeleteDialog(paymentReceivesSelectedRows);
    };
    return (
      <DashboardActionsBar>
        <NavbarGroup>
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
            onClick={handleBulkDelete}
            disabled={isValidatingBulkDeletePaymentReceives}
          />
        </NavbarGroup>
      </DashboardActionsBar>
    );
  }
  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <DashboardActionViewsList
          resourceName={'payment_receives'}
          views={paymentReceivesViews}
          onChange={handleTabChange}
        />
        <NavbarDivider />
        <Can I={PaymentReceiveAction.Create} a={AbilitySubject.PaymentReceive}>
          <Button
            className={Classes.MINIMAL}
            icon={<PlusIcon />}
            text={<T id={'new_payment_received'} />}
            onClick={handleClickNewPaymentReceive}
          />
        </Can>
        <AdvancedFilterPopover
          advancedFilterProps={{
            conditions: paymentFilterConditions,
            defaultFieldKey: 'payment_receive_no',
            fields: fields,
            onFilterChange: (filterConditions: any) => {
              setPaymentReceivesTableState({ filterRoles: filterConditions });
            },
          }}
        >
          <DashboardFilterButton
            conditionsCount={paymentFilterConditions.length}
          />
        </AdvancedFilterPopover>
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
          initialValue={paymentReceivesTableSize}
          onChange={handleTableRowSizeChange}
        />
        <NavbarDivider />
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={(searchKeyword) =>
            setPaymentReceivesTableState({ searchKeyword })
          }
          isLoading={isPaymentReceivesFetching}
        />
        <Popover
          minimal={true}
          interactionKind={PopoverInteractionKind.CLICK}
          position={Position.BOTTOM_RIGHT}
          modifiers={{
            offset: { options: { offset: [0, 4] } },
          }}
          content={
            <Menu>
              <MenuItem
                onClick={handleCustomizeBtnClick}
                text={'Customize Templates'}
              />
            </Menu>
          }
        >
          <Button icon={<GearIcon />} minimal={true} />
        </Popover>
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

export const PaymentsReceivedActionsBar = FF.pipe(
  PaymentsReceivedActionsBarInner,
  withDrawerActions,
  withDialogActions,
  withPaymentsReceived(
    ({ paymentReceivesTableState, paymentReceivesSelectedRows }) => ({
      paymentReceivesTableState,
      searchKeyword: paymentReceivesTableState.searchKeyword,
      paymentFilterConditions: paymentReceivesTableState.filterRoles,
      paymentReceivesSelectedRows,
    }),
  ),
  withPaymentsReceivedActions,
);
