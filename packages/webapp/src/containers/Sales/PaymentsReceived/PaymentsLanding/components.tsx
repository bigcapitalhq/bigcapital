import {
  Intent,
  Button,
  Popover,
  Menu,
  MenuItem,
  MenuDivider,
  Position,
} from '@blueprintjs/core';
import {
  DotsThreeIcon,
  EnvelopeIcon,
  FileLinesIcon,
  PencilIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import React from 'react';
import intl from 'react-intl-universal';
import type { PaymentsReceivedListResponse } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { Can } from '@/components';
import { MoneyDisplay } from '@/components/Money/MoneyDisplay';
import {
  PaymentReceiveAction,
  AbilitySubject,
} from '@/constants/abilityOption';
import { CLASSES } from '@/constants/classes';
import { safeCallback } from '@/utils';

export type PaymentReceiveTableRow = NonNullable<
  PaymentsReceivedListResponse['data']
>[number];

interface PaymentReceiveActionsPayload {
  onEdit: (paymentReceive: PaymentReceiveTableRow) => void;
  onDelete: (paymentReceive: PaymentReceiveTableRow) => void;
  onViewDetails: (paymentReceive: PaymentReceiveTableRow) => void;
  onSendMail: (paymentReceive: PaymentReceiveTableRow) => void;
}

interface ActionsMenuProps {
  row: { original: PaymentReceiveTableRow };
  payload: PaymentReceiveActionsPayload;
}

export function ActionsMenu({
  row: { original: paymentReceive },
  payload: { onEdit, onDelete, onViewDetails, onSendMail },
}: ActionsMenuProps) {
  return (
    <Menu>
      <MenuItem
        icon={<FileLinesIcon />}
        text={intl.get('view_details')}
        onClick={safeCallback(onViewDetails, paymentReceive)}
      />
      <Can I={PaymentReceiveAction.Edit} a={AbilitySubject.PaymentReceive}>
        <MenuItem
          icon={<EnvelopeIcon />}
          text={'Send Mail'}
          onClick={safeCallback(onSendMail, paymentReceive)}
        />
        <MenuDivider />
        <MenuItem
          icon={<PencilIcon />}
          text={intl.get('edit_payment_received')}
          onClick={safeCallback(onEdit, paymentReceive)}
        />
      </Can>
      <Can I={PaymentReceiveAction.Delete} a={AbilitySubject.PaymentReceive}>
        <MenuDivider />
        <MenuItem
          text={intl.get('delete_payment_received')}
          intent={Intent.DANGER}
          onClick={safeCallback(onDelete, paymentReceive)}
          icon={<TrashIcon />}
        />
      </Can>
    </Menu>
  );
}

interface ActionsCellProps {
  row: { original: PaymentReceiveTableRow };
  payload: PaymentReceiveActionsPayload;
  [key: string]: any;
}

export function ActionsCell(props: ActionsCellProps) {
  return (
    <Popover
      content={<ActionsMenu {...props} />}
      position={Position.RIGHT_BOTTOM}
    >
      <Button icon={<DotsThreeIcon />} />
    </Popover>
  );
}

const column = createColumnHelper<BP_TableFeatures, PaymentReceiveTableRow>();

export function usePaymentReceivesColumns() {
  return React.useMemo(
    () =>
      column.columns([
        column.accessor('formattedPaymentDate', {
          id: 'payment_date',
          header: intl.get('payment_date'),
          size: 200,
        }),
        column.accessor((row) => row.customer?.displayName, {
          id: 'customer',
          header: intl.get('customer_name'),
          size: 200,
        }),
        column.accessor('formattedAmount', {
          id: 'amount',
          header: intl.get('amount'),
          size: 200,
          cell: ({ getValue }) => <MoneyDisplay>{getValue()}</MoneyDisplay>,
          meta: {
            textAlign: 'right',
          },
        }),
        column.accessor('paymentReceiveNo', {
          id: 'payment_receive_no',
          header: intl.get('payment_received_no'),
          size: 200,
          meta: { bodyCellInnerClassName: CLASSES.TEXT_MUTED },
        }),
        column.accessor((row) => row.depositAccount?.name, {
          id: 'deposit_account',
          header: intl.get('deposit_account'),
          size: 200,
        }),
        column.accessor('referenceNo', {
          id: 'reference_no',
          header: intl.get('reference_no'),
          size: 150,
          meta: { bodyCellInnerClassName: CLASSES.TEXT_MUTED },
        }),
      ]),
    [],
  );
}
