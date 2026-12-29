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
  CheckIcon,
  EnvelopeIcon,
  FileLinesIcon,
  PencilIcon,
  PrinterIcon,
  TrashIcon,
  XIcon,
} from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import React from 'react';
import intl from 'react-intl-universal';
import type { SaleEstimatesListResponse } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { FormatDate, Money, Choose, If, Can } from '@/components';
import { MoneyDisplay } from '@/components/Money/MoneyDisplay';
import { SaleEstimateAction, AbilitySubject } from '@/constants/abilityOption';
import { CLASSES } from '@/constants/classes';
import { safeCallback } from '@/utils';

export type EstimateTableRow = NonNullable<
  SaleEstimatesListResponse['data']
>[number];

interface EstimateActionsPayload {
  onEdit: (estimate: EstimateTableRow) => void;
  onDeliver: (estimate: EstimateTableRow) => void;
  onReject: (estimate: EstimateTableRow) => void;
  onApprove: (estimate: EstimateTableRow) => void;
  onDelete: (estimate: EstimateTableRow) => void;
  onConvert: (estimate: EstimateTableRow) => void;
  onViewDetails: (estimate: EstimateTableRow) => void;
  onPrint: (estimate: EstimateTableRow) => void;
  onSendMail: (estimate: EstimateTableRow) => void;
}

interface ActionsMenuProps {
  row: { original: EstimateTableRow };
  payload: EstimateActionsPayload;
}

function getEstimateStatus(row: EstimateTableRow) {
  if (row.isApproved)
    return { text: intl.get('approved'), intent: Intent.SUCCESS };
  if (row.isRejected)
    return { text: intl.get('rejected'), intent: Intent.DANGER };
  if (row.isExpired)
    return {
      text: intl.get('estimate.status.expired'),
      intent: Intent.WARNING,
    };
  if (row.isDelivered)
    return { text: intl.get('delivered'), intent: Intent.SUCCESS };
  return { text: intl.get('draft'), intent: Intent.NONE };
}

export const statusAccessor = (row: EstimateTableRow) => {
  const { text, intent } = getEstimateStatus(row);
  return (
    <Tag intent={intent} round minimal>
      {text}
    </Tag>
  );
};

export function ActionsMenu({
  row: { original },
  payload: {
    onEdit,
    onDeliver,
    onReject,
    onApprove,
    onDelete,
    onConvert,
    onViewDetails,
    onPrint,
    onSendMail,
  },
}: ActionsMenuProps) {
  return (
    <Menu>
      <MenuItem
        icon={<FileLinesIcon />}
        text={intl.get('view_details')}
        onClick={safeCallback(onViewDetails, original)}
      />
      <Can I={SaleEstimateAction.Edit} a={AbilitySubject.Estimate}>
        <MenuDivider />
        <MenuItem
          icon={<PencilIcon />}
          text={intl.get('edit_estimate')}
          onClick={safeCallback(onEdit, original)}
        />
        <If condition={!original.isConvertedToInvoice}>
          <MenuItem
            icon={<ArrowRightIcon />}
            text={intl.get('convert_to_invoice')}
            onClick={safeCallback(onConvert, original)}
          />
        </If>

        <If condition={!original.isDelivered}>
          <MenuItem
            icon={<CheckIcon size={18} />}
            text={intl.get('mark_as_delivered')}
            onClick={safeCallback(onDeliver, original)}
          />
        </If>
        <Choose>
          <Choose.When
            condition={!!(original.isDelivered && original.isApproved)}
          >
            <MenuItem
              icon={<XIcon />}
              text={intl.get('mark_as_rejected')}
              onClick={safeCallback(onReject, original)}
            />
          </Choose.When>
          <Choose.When
            condition={!!(original.isDelivered && original.isRejected)}
          >
            <MenuItem
              icon={<CheckIcon size={18} />}
              text={intl.get('mark_as_approved')}
              onClick={safeCallback(onApprove, original)}
            />
          </Choose.When>
          <Choose.When condition={!!original.isDelivered}>
            <MenuItem
              icon={<CheckIcon size={18} />}
              text={intl.get('mark_as_approved')}
              onClick={safeCallback(onApprove, original)}
            />
            <MenuItem
              icon={<XIcon />}
              text={intl.get('mark_as_rejected')}
              onClick={safeCallback(onReject, original)}
            />
          </Choose.When>
        </Choose>
        <MenuItem
          icon={<EnvelopeIcon />}
          text={'Send Mail'}
          onClick={safeCallback(onSendMail, original)}
        />
      </Can>
      <Can I={SaleEstimateAction.View} a={AbilitySubject.Estimate}>
        <MenuItem
          icon={<PrinterIcon />}
          text={intl.get('print')}
          onClick={safeCallback(onPrint, original)}
        />
      </Can>
      <Can I={SaleEstimateAction.Delete} a={AbilitySubject.Estimate}>
        <MenuDivider />
        <MenuItem
          text={intl.get('delete_estimate')}
          intent={Intent.DANGER}
          onClick={safeCallback(onDelete, original)}
          icon={<TrashIcon />}
        />
      </Can>
    </Menu>
  );
}

const column = createColumnHelper<BP_TableFeatures, EstimateTableRow>();

export function useEstimatesTableColumns() {
  return React.useMemo(
    () =>
      column.columns([
        column.accessor('formattedEstimateDate', {
          id: 'estimate_date',
          header: intl.get('estimate_date'),
          size: 140,
        }),
        column.accessor((row) => row.customer?.displayName, {
          id: 'customer',
          header: intl.get('customer_name'),
          size: 200,
        }),
        column.accessor('expirationDate', {
          id: 'expiration_date',
          header: intl.get('expiration_date'),
          size: 150,
          cell: ({ getValue }) => <FormatDate value={getValue()} />,
          meta: { bodyCellInnerClassName: CLASSES.TEXT_MUTED },
        }),
        column.accessor('estimateNumber', {
          id: 'estimate_number',
          header: intl.get('estimate_number'),
          size: 150,
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
        }),
        column.accessor('amount', {
          id: 'amount',
          header: intl.get('amount'),
          size: 160,
          meta: {
            textAlign: 'right',
            bodyCellInnerClassName: CLASSES.FEATURED_CELL,
          },
          cell: ({ getValue, row }) => (
            <MoneyDisplay>
              <Money amount={getValue()} currency={row.original.currencyCode} />
            </MoneyDisplay>
          ),
        }),
        column.accessor((row) => getEstimateStatus(row).text, {
          id: 'status',
          header: intl.get('status'),
          size: 140,
          cell: ({ row }) => statusAccessor(row.original),
        }),
        column.accessor('reference', {
          id: 'reference_no',
          header: intl.get('reference_no'),
          size: 170,
        }),
      ]),
    [],
  );
}
