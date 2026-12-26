import { Intent, Menu, MenuItem, MenuDivider } from '@blueprintjs/core';
import { PencilIcon, TrashIcon } from '@blueprintjs/icons/next';
import clsx from 'classnames';
import React from 'react';
import intl from 'react-intl-universal';
import type { ItemAssociatedInvoicesResponse } from '@bigcapital/sdk-ts';
import { Can, FormatDateCell } from '@/components';
import { SaleInvoiceAction, AbilitySubject } from '@/constants/abilityOption';
import { CLASSES } from '@/constants/classes';
import { safeCallback } from '@/utils';

export type ItemInvoiceTransaction = ItemAssociatedInvoicesResponse[number];

interface ActionsMenuProps {
  row: { original: ItemInvoiceTransaction };
  payload: {
    onEdit: (row: ItemInvoiceTransaction) => void;
    onDelete: (row: ItemInvoiceTransaction) => void;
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
      <Can I={SaleInvoiceAction.Edit} a={AbilitySubject.Invoice}>
        <MenuItem
          icon={<PencilIcon />}
          text={intl.get('invoice_transactions.action.edit_transaction')}
          onClick={safeCallback(onEdit, original)}
        />
      </Can>
      <Can I={SaleInvoiceAction.Delete} a={AbilitySubject.Invoice}>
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
 * Retrieve invoice payment transactions associated with item table columns.
 */
export const useInvoicePaymentTransactionsColumns = () => {
  return React.useMemo(
    () => [
      {
        id: 'invoice_date',
        Header: intl.get('date'),
        accessor: 'formattedInvoiceDate',
        Cell: FormatDateCell,
        width: 120,
        className: 'invoice_date',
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
        id: 'invoice_no',
        Header: intl.get('invoice_no__'),
        accessor: 'invoiceNumber',
        width: 120,
        className: 'invoice_no',
        textOverview: true,
      },
      {
        id: 'qunatity',
        Header: intl.get('item.drawer_quantity_sold'),
        accessor: 'quantity',
        align: 'right',
        width: 100,
      },
      {
        id: 'rate',
        Header: intl.get('rate'),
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
