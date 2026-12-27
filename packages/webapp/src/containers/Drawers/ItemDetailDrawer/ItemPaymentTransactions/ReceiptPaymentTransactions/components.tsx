import { Intent, Menu, MenuItem, MenuDivider } from '@blueprintjs/core';
import { PencilIcon, TrashIcon } from '@blueprintjs/icons/next';
import clsx from 'classnames';
import React from 'react';
import intl from 'react-intl-universal';
import type { ItemAssociatedReceiptsResponse } from '@bigcapital/sdk-ts';
import { Can, FormatDateCell } from '@/components';
import { SaleReceiptAction, AbilitySubject } from '@/constants/abilityOption';
import { CLASSES } from '@/constants/classes';
import { safeCallback } from '@/utils';

export type ItemReceiptTransaction = ItemAssociatedReceiptsResponse[number];

interface ActionsMenuProps {
  row: { original: ItemReceiptTransaction };
  payload: {
    onEdit: (row: ItemReceiptTransaction) => void;
    onDelete: (row: ItemReceiptTransaction) => void;
  };
}

/**
 * Table actions menu.
 */
export function ActionsMenu({
  row: { original },
  payload: { onEdit, onDelete },
}: ActionsMenuProps) {
  return (
    <Menu>
      <Can I={SaleReceiptAction.Edit} a={AbilitySubject.Receipt}>
        <MenuItem
          icon={<PencilIcon />}
          text={intl.get('invoice_transactions.action.edit_transaction')}
          onClick={safeCallback(onEdit, original)}
        />
      </Can>
      <Can I={SaleReceiptAction.Edit} a={AbilitySubject.Receipt}>
        <MenuDivider />
        <MenuItem
          text={intl.get('invoice_transactions.action.delete_transaction')}
          intent={Intent.DANGER}
          onClick={safeCallback(onDelete, original)}
          icon={<TrashIcon />}
        />
      </Can>
    </Menu>
  );
}

/**
 * Retrieve receipt transactions associated with item table columns.
 */
export const useReceiptTransactionsColumns = () => {
  return React.useMemo(
    () => [
      {
        id: 'receipt_date',
        Header: intl.get('date'),
        accessor: 'formattedReceiptDate',
        Cell: FormatDateCell,
        width: 120,
        className: 'receipt_date',
        textOverview: true,
      },
      {
        id: 'customer',
        Header: intl.get('customer'),
        accessor: 'customerDisplayName',
        width: 140,
        className: 'customer',
        textOverview: true,
      },
      {
        id: 'receipt_number',
        Header: intl.get('receipt_no'),
        accessor: 'receipNumber',
        width: 120,
        className: 'receipt_number',
        clickable: true,
        textOverview: true,
      },
      {
        id: 'qunatity',
        Header: intl.get('item.drawer_quantity_sold'),
        accessor: 'formattedQuantity',
        align: 'right',
        width: 100,
      },
      {
        id: 'rate',
        Header: 'Rate',
        accessor: 'formattedRate',
        align: 'right',
        width: 100,
        className: clsx(CLASSES.FONT_BOLD),
        textOverview: true,
      },
      {
        id: 'amount',
        Header: intl.get('total'),
        accessor: 'formattedAmount',
        align: 'right',
        width: 100,
        className: clsx(CLASSES.FONT_BOLD),
        textOverview: true,
      },
    ],
    [],
  );
};
