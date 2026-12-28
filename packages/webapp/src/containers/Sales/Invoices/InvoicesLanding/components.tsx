import {
  Intent,
  Tag,
  Menu,
  MenuItem,
  MenuDivider,
  Classes,
} from '@blueprintjs/core';
import {
  ArrowRightIcon,
  CreditCardIcon,
  EnvelopeIcon,
  FileLinesIcon,
  PaperPlaneIcon,
  PencilIcon,
  PrinterIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import React from 'react';
import intl from 'react-intl-universal';
import { InvoiceCustomerName } from '../InvoiceCustomerName';
import type { SaleInvoicesListResponse } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { FormatDate, AppToaster, If, Can } from '@/components';
import { MoneyDisplay } from '@/components/Money/MoneyDisplay';
import {
  SaleInvoiceAction,
  PaymentReceiveAction,
  AbilitySubject,
} from '@/constants/abilityOption';
import { CLASSES } from '@/constants/classes';
import { formattedAmount, safeCallback } from '@/utils';

export type InvoiceTableRow = NonNullable<
  SaleInvoicesListResponse['data']
>[number];

interface InvoiceActionsPayload {
  onEdit: (invoice: InvoiceTableRow) => void;
  onDeliver: (invoice: InvoiceTableRow) => void;
  onDelete: (invoice: InvoiceTableRow) => void;
  onConvert: (invoice: InvoiceTableRow) => void;
  onQuick: (invoice: InvoiceTableRow) => void;
  onViewDetails: (invoice: InvoiceTableRow) => void;
  onPrint: (invoice: InvoiceTableRow) => void;
  onSendMail: (invoice: InvoiceTableRow) => void;
}

interface ActionsMenuProps {
  row: { original: InvoiceTableRow };
  payload: InvoiceActionsPayload;
}

interface DeleteError {
  type: string;
}

function getInvoiceStatus(invoice: InvoiceTableRow) {
  if (invoice.isDelivered) {
    if (invoice.isFullyPaid)
      return { text: intl.get('paid'), intent: Intent.SUCCESS };
    if (invoice.isOverdue) {
      return {
        text: intl.get('overdue_by', { overdue: invoice.overdueDays }),
        intent: Intent.DANGER,
      };
    }
    return {
      text: intl.get('due_in', { due: invoice.remainingDays }),
      intent: Intent.WARNING,
    };
  }
  if (invoice.isPartiallyPaid) {
    return {
      text: intl.get('day_partially_paid', {
        due: formattedAmount(invoice.dueAmount, invoice.currencyCode),
      }),
      intent: Intent.PRIMARY,
    };
  }
  return { text: intl.get('draft'), intent: Intent.NONE };
}

export function InvoiceStatus({ invoice }: { invoice: InvoiceTableRow }) {
  const { text, intent } = getInvoiceStatus(invoice);
  return (
    <Tag intent={intent} round minimal>
      {text}
    </Tag>
  );
}

export const handleDeleteErrors = (errors: DeleteError[]) => {
  if (
    errors.find(
      (error) => error.type === 'INVOICE_HAS_ASSOCIATED_PAYMENT_ENTRIES',
    )
  ) {
    AppToaster.show({
      message: intl.get('the_invoice_cannot_be_deleted'),
      intent: Intent.DANGER,
    });
  }
  if (
    errors.find(
      (error) => error.type === 'INVOICE_AMOUNT_SMALLER_THAN_PAYMENT_AMOUNT',
    )
  ) {
    AppToaster.show({
      message: intl.get('the_payment_amount_that_received'),
      intent: Intent.DANGER,
    });
  }
  if (
    errors.find(
      (error) => error.type === 'SALE_INVOICE_HAS_APPLIED_TO_CREDIT_NOTES',
    )
  ) {
    AppToaster.show({
      message: intl.get(
        'invoices.error.you_couldn_t_delete_sale_invoice_that_has_reconciled',
      ),
      intent: Intent.DANGER,
    });
  }
  if (errors.find((e) => e.type === 'CANNOT_DELETE_TRANSACTION_MATCHED')) {
    AppToaster.show({
      intent: Intent.DANGER,
      message: 'Cannot delete a transaction matched with a bank transaction.',
    });
  }
};

export function ActionsMenu({
  payload: {
    onEdit,
    onDeliver,
    onDelete,
    onConvert,
    onQuick,
    onViewDetails,
    onPrint,
    onSendMail,
  },
  row: { original },
}: ActionsMenuProps) {
  return (
    <Menu>
      <MenuItem
        icon={<FileLinesIcon />}
        text={intl.get('view_details')}
        onClick={safeCallback(onViewDetails, original)}
      />
      <Can I={SaleInvoiceAction.Edit} a={AbilitySubject.Invoice}>
        <MenuDivider />
        <MenuItem
          icon={<PencilIcon />}
          text={intl.get('edit_invoice')}
          onClick={safeCallback(onEdit, original)}
        />
        <MenuItem
          icon={<ArrowRightIcon />}
          text={intl.get('invoice.convert_to_credit_note')}
          onClick={safeCallback(onConvert, original)}
        />
        <If condition={!original.isDelivered}>
          <MenuItem
            icon={<PaperPlaneIcon />}
            text={intl.get('mark_as_delivered')}
            onClick={safeCallback(onDeliver, original)}
          />
        </If>
      </Can>
      <Can I={PaymentReceiveAction.Create} a={AbilitySubject.PaymentReceive}>
        <If condition={!!(original.isDelivered && !original.isFullyPaid)}>
          <MenuItem
            icon={<CreditCardIcon />}
            text={intl.get('add_payment')}
            onClick={safeCallback(onQuick, original)}
          />
        </If>
      </Can>
      <Can I={SaleInvoiceAction.Edit} a={AbilitySubject.Invoice}>
        <MenuItem
          icon={<EnvelopeIcon />}
          text={'Send Mail'}
          onClick={safeCallback(onSendMail, original)}
        />
      </Can>
      <Can I={SaleInvoiceAction.View} a={AbilitySubject.Invoice}>
        <MenuItem
          icon={<PrinterIcon />}
          text={intl.get('print')}
          onClick={safeCallback(onPrint, original)}
        />
      </Can>
      <Can I={SaleInvoiceAction.Delete} a={AbilitySubject.Invoice}>
        <MenuDivider />
        <MenuItem
          text={intl.get('delete_invoice')}
          intent={Intent.DANGER}
          onClick={safeCallback(onDelete, original)}
          icon={<TrashIcon />}
        />
      </Can>
    </Menu>
  );
}

const column = createColumnHelper<BP_TableFeatures, InvoiceTableRow>();

export function useInvoicesTableColumns() {
  return React.useMemo(
    () =>
      column.columns([
        column.accessor('invoiceDateFormatted', {
          id: 'invoice_date',
          header: intl.get('invoice_date'),
          size: 140,
        }),
        column.accessor((invoice) => invoice.customer?.displayName, {
          id: 'customer',
          header: intl.get('customer_name'),
          size: 225,
          /**
           * Preserve the text accessor for sorting and leave room for the channel logo.
           */
          cell: ({ getValue, row }) => (
            <InvoiceCustomerName provider={row.original.salesChannelProvider}>
              <span className={Classes.TEXT_OVERFLOW_ELLIPSIS}>
                {getValue()}
              </span>
            </InvoiceCustomerName>
          ),
        }),
        column.accessor('invoiceNo', {
          id: 'invoice_no',
          header: intl.get('invoice_no__'),
          size: 170,
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
        }),
        column.accessor('totalFormatted', {
          id: 'amount',
          header: intl.get('amount'),
          size: 130,
          meta: {
            textAlign: 'right',
            bodyCellInnerClassName: CLASSES.FEATURED_CELL,
          },
          cell: ({ getValue }) => <MoneyDisplay>{getValue()}</MoneyDisplay>,
        }),
        column.accessor((invoice) => getInvoiceStatus(invoice).text, {
          id: 'status',
          header: intl.get('status'),
          size: 170,
          cell: ({ row }) => <InvoiceStatus invoice={row.original} />,
        }),
        column.accessor('dueDate', {
          id: 'due_date',
          header: intl.get('due_date'),
          size: 145,
          cell: ({ getValue }) => <FormatDate value={getValue()} />,
        }),
        column.accessor('referenceNo', {
          id: 'reference_no',
          header: intl.get('reference_no'),
          size: 170,
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
        }),
      ]),
    [],
  );
}
