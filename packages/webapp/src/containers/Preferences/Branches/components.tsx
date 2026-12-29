import { Intent, Menu, MenuDivider, MenuItem } from '@blueprintjs/core';
import {
  CheckIcon,
  PencilIcon,
  StarIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import type { Branch } from '@bigcapital/sdk-ts';
import { If } from '@/components';
import { safeCallback } from '@/utils';

export interface ActionsMenuPayload {
  onEdit?: (branch: Branch) => void;
  onDelete?: (branch: Branch) => void;
  onMarkPrimary?: (branch: Branch) => void;
}

interface ActionsMenuProps {
  payload: ActionsMenuPayload;
  row: { original: Branch };
}

/**
 * Context menu of Branches.
 */
export function ActionsMenu({
  payload: { onEdit, onDelete, onMarkPrimary },
  row: { original },
}: ActionsMenuProps) {
  return (
    <Menu>
      <MenuItem
        icon={<PencilIcon />}
        text={intl.get('branches.action.edit_branch')}
        onClick={safeCallback(onEdit, original)}
      />
      <If condition={!original.primary}>
        <MenuItem
          icon={<CheckIcon size={18} />}
          text={intl.get('branches.action.mark_as_primary')}
          onClick={safeCallback(onMarkPrimary, original)}
        />
      </If>
      <MenuDivider />
      <MenuItem
        icon={<TrashIcon />}
        text={intl.get('branches.action.delete_branch')}
        onClick={safeCallback(onDelete, original)}
        intent={Intent.DANGER}
      />
    </Menu>
  );
}

interface BranchNameCellProps {
  value: string;
  row: { original: Branch };
}

/**
 * Branch name cell.
 */
function BranchNameCell({ value, row: { original } }: BranchNameCellProps) {
  return (
    <span>
      {value} {original.primary && <StarIcon />}
    </span>
  );
}

/**
 * Retrieve branches table columns
 */
export function useBranchesTableColumns() {
  return React.useMemo(
    () => [
      {
        id: 'name',
        Header: intl.get('branches.column.branch_name'),
        accessor: 'name',
        Cell: BranchNameCell,
        width: '120',
        disableSortBy: true,
        textOverview: true,
      },
      {
        id: 'code',
        Header: intl.get('branches.column.code'),
        accessor: 'code',
        width: '100',
        disableSortBy: true,
        textOverview: true,
      },
      {
        Header: intl.get('branches.column.address'),
        accessor: 'address',
        width: '180',
        disableSortBy: true,
        textOverview: true,
      },
      {
        Header: intl.get('branches.column.phone_number'),
        accessor: 'phoneNumber',
        width: '120',
        disableSortBy: true,
      },
    ],
    [],
  );
}
