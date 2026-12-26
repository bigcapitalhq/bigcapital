import { Intent, Tag, Menu, MenuItem, MenuDivider } from '@blueprintjs/core';
import {
  CheckIcon,
  FileLinesIcon,
  PaperPlaneIcon,
  PencilIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import {
  FormatDateCell,
  FormattedMessage as T,
  Choose,
  If,
} from '@/components';
import { safeCallback } from '@/utils';

interface WarehouseTransferRow {
  id: number;
  isTransferred?: boolean;
  isInitiated?: boolean;
}

interface ActionsMenuPayload {
  onEdit?: (row: WarehouseTransferRow) => void;
  onDelete?: (row: WarehouseTransferRow) => void;
  onViewDetails?: (row: WarehouseTransferRow) => void;
  onInitate?: (row: WarehouseTransferRow) => void;
  onTransfer?: (row: WarehouseTransferRow) => void;
}

interface ActionsMenuProps {
  payload: ActionsMenuPayload;
  row: { original: WarehouseTransferRow };
}

export function ActionsMenu({
  payload: { onEdit, onDelete, onViewDetails, onInitate, onTransfer },
  row: { original },
}: ActionsMenuProps) {
  return (
    <Menu>
      <MenuItem
        icon={<FileLinesIcon />}
        text={intl.get('view_details')}
        onClick={safeCallback(onViewDetails, original)}
      />
      <MenuDivider />
      <MenuItem
        icon={<PencilIcon />}
        text={intl.get('warehouse_transfer.action.edit_warehouse_transfer')}
        onClick={safeCallback(onEdit, original)}
      />

      <If condition={Boolean(!original.isTransferred && !original.isInitiated)}>
        <MenuItem
          icon={<CheckIcon size={18} />}
          text={intl.get('warehouse_transfer.action.initiate_transfer')}
          onClick={safeCallback(onInitate, original)}
        />
      </If>
      <If condition={Boolean(original.isInitiated && !original.isTransferred)}>
        <MenuItem
          icon={<PaperPlaneIcon />}
          text={intl.get('warehouse_transfer.action.mark_as_transferred')}
          onClick={safeCallback(onTransfer, original)}
        />
      </If>

      <MenuDivider />
      <MenuItem
        text={intl.get('warehouse_transfer.action.delete_warehouse_transfer')}
        intent={Intent.DANGER}
        onClick={safeCallback(onDelete, original)}
        icon={<TrashIcon />}
      />
    </Menu>
  );
}

/**
 * Status accessor.
 */
export function StatusAccessor(warehouse: WarehouseTransferRow) {
  return (
    <Choose>
      <Choose.When
        condition={Boolean(warehouse.isInitiated && !warehouse.isTransferred)}
      >
        <Tag minimal={true} intent={Intent.WARNING} round={true}>
          <T id={'warehouse_transfer.label.transfer_initiated'} />
        </Tag>
      </Choose.When>
      <Choose.When
        condition={Boolean(warehouse.isInitiated && warehouse.isTransferred)}
      >
        <Tag minimal={true} intent={Intent.SUCCESS} round={true}>
          <T id={'warehouse_transfer.label.transferred'} />
        </Tag>
      </Choose.When>

      <Choose.Otherwise>
        <Tag minimal={true} intent={Intent.NONE} round={true}>
          <T id={'draft'} />
        </Tag>
      </Choose.Otherwise>
    </Choose>
  );
}

/**
 * Retrieve warehouse transfer table columns.
 */
export function useWarehouseTransfersTableColumns() {
  return React.useMemo(
    () => [
      {
        id: 'date',
        Header: intl.get('date'),
        accessor: 'formattedDate',
        Cell: FormatDateCell,
        width: 120,
        className: 'date',
        clickable: true,
        textOverview: true,
      },
      {
        id: 'transaction_number',
        Header: intl.get('warehouse_transfer.column.transfer_no'),
        accessor: 'transactionNumber',
        width: 100,
        className: 'transaction_number',
        clickable: true,
        textOverview: true,
      },
      {
        id: 'from_warehouse',
        Header: intl.get('warehouse_transfer.column.from_warehouse'),
        accessor: 'fromWarehouse.name',
        width: 140,
        className: 'from_warehouse',
        clickable: true,
        textOverview: true,
      },
      {
        id: 'to_warehouse',
        Header: intl.get('warehouse_transfer.column.to_warehouse'),
        accessor: 'toWarehouse.name',
        width: 140,
        className: 'to_warehouse',
        clickable: true,
        textOverview: true,
      },
      {
        id: 'status',
        Header: intl.get('status'),
        accessor: StatusAccessor,
        width: 140,
        className: 'status',
        clickable: true,
      },
    ],
    [],
  );
}
