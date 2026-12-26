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
import { useBulkDeleteWarehouseTransfersDialog } from './hooks/use-bulk-delete-warehouse-transfers-dialog';
import { useWarehouseTranfersListContext } from './WarehouseTransfersListProvider';
import { withWarehouseTransfers } from './withWarehouseTransfers';
import { withWarehouseTransfersActions } from './withWarehouseTransfersActions';
import type { WithWarehouseTransfersProps } from './withWarehouseTransfers';
import type { WithWarehouseTransfersActionsProps } from './withWarehouseTransfersActions';
import type { IFilterRole } from '@/components/AdvancedFilter/interfaces';
import {
  FormattedMessage as T,
  AdvancedFilterPopover,
  DashboardFilterButton,
  DashboardRowsHeightButton,
  DashboardActionViewsList,
  DashboardActionsBar,
} from '@/components';
import { useSaveSettings } from '@/hooks/query';

interface WarehouseTransfersActionsBarInnerProps
  extends Pick<
      WithWarehouseTransfersActionsProps,
      'setWarehouseTransferTableState'
    >,
    Pick<WithWarehouseTransfersProps, 'warehouseTransferSelectedRows'> {
  warehouseTransferFilterRoles: IFilterRole[];
}

interface ViewOption {
  slug?: string;
}

/**
 * Warehouse Transfers actions bar.
 */
function WarehouseTransfersActionsBarInner({
  // #withWarehouseTransfers
  warehouseTransferFilterRoles,
  warehouseTransferSelectedRows = [],

  // #withWarehouseTransfersActions
  setWarehouseTransferTableState,
}: WarehouseTransfersActionsBarInnerProps) {
  const { mutateAsync: saveSettings } = useSaveSettings();

  const history = useHistory();

  const { openBulkDeleteDialog, isValidatingBulkDeleteWarehouseTransfers } =
    useBulkDeleteWarehouseTransfersDialog();

  // credit note list context.
  const { WarehouseTransferView, fields, refresh, warehouseTransferSettings } =
    useWarehouseTranfersListContext();
  const warehouseTransferTableSize = warehouseTransferSettings?.tableSize;

  // Handle new warehouse transfer button click.
  const handleClickNewWarehouseTransfer = () => {
    history.push('/warehouses-transfers/new');
  };

  // Handle click a refresh warehouse transfers
  const handleRefreshBtnClick = () => {
    refresh();
  };

  // Handle views tab change.
  const handleTabChange = (view: ViewOption | null) => {
    setWarehouseTransferTableState({ viewSlug: view ? view.slug : null });
  };

  // Handle table row size change.
  const handleTableRowSizeChange = (size: string) => {
    saveSettings({
      options: [{ group: 'warehouseTransfers', key: 'tableSize', value: size }],
    });
  };

  // Handle bulk delete button click.
  const handleBulkDelete = () => {
    openBulkDeleteDialog(warehouseTransferSelectedRows as number[]);
  };

  if (!isEmpty(warehouseTransferSelectedRows)) {
    return (
      <DashboardActionsBar>
        <NavbarGroup>
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
            onClick={handleBulkDelete}
            disabled={isValidatingBulkDeleteWarehouseTransfers}
          />
        </NavbarGroup>
      </DashboardActionsBar>
    );
  }

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <DashboardActionViewsList
          allMenuItem={true}
          resourceName={'warehouse_transfer'}
          views={WarehouseTransferView}
          onChange={handleTabChange}
        />
        <NavbarDivider />

        <Button
          className={Classes.MINIMAL}
          icon={<PlusIcon />}
          text={<T id={'warehouse_transfer.action.new_warehouse_transfer'} />}
          onClick={handleClickNewWarehouseTransfer}
        />
        <NavbarDivider />

        <AdvancedFilterPopover
          advancedFilterProps={{
            conditions: warehouseTransferFilterRoles,
            defaultFieldKey: 'created_at',
            fields: fields,
            onFilterChange: (filterConditions: IFilterRole[]) => {
              setWarehouseTransferTableState({
                filterRoles: filterConditions,
              });
            },
          }}
        >
          <DashboardFilterButton
            conditionsCount={warehouseTransferFilterRoles.length}
          />
        </AdvancedFilterPopover>

        <Button
          className={Classes.MINIMAL}
          icon={<PrinterIcon />}
          text={<T id={'print'} />}
        />
        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowInIcon />}
          text={<T id={'import'} />}
        />
        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowOutIcon />}
          text={<T id={'export'} />}
        />
        <NavbarDivider />
        <DashboardRowsHeightButton
          initialValue={warehouseTransferTableSize}
          onChange={handleTableRowSizeChange}
        />
        <NavbarDivider />
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        <Button
          className={Classes.MINIMAL}
          icon={<ArrowsCwIcon size={14} />}
          onClick={handleRefreshBtnClick}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const WarehouseTransfersActionsBar = FF.pipe(
  WarehouseTransfersActionsBarInner,
  withWarehouseTransfers(
    ({ warehouseTransferTableState, warehouseTransferSelectedRows }) => ({
      warehouseTransferFilterRoles:
        warehouseTransferTableState?.filterRoles ?? [],
      warehouseTransferSelectedRows,
    }),
  ),
  withWarehouseTransfersActions,
);
