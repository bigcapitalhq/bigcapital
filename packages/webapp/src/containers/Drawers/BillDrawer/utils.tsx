import {
  Button,
  Popover,
  PopoverInteractionKind,
  Position,
  MenuItem,
  Menu,
  Intent,
  Tag,
} from '@blueprintjs/core';
import { DotsThreeIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { useBillDrawerContext } from './BillDrawerProvider';
import type { Bill } from '@bigcapital/sdk-ts';
import {
  TextOverviewTooltipCell,
  FormattedMessage as T,
  Choose,
} from '@/components';
import { Features } from '@/constants/features';
import { getEntryBatchAllocationsSummary } from '@/ee/batches/components';
import { useFeatureCan } from '@/hooks/state';
import { getColumnWidth } from '@/utils';

interface BillDetailsStatusProps {
  bill: Bill;
}

interface BillMenuItemPayload {
  onConvert: () => void;
  onAllocateLandedCost: () => void;
}

interface BillMenuItemProps {
  payload: BillMenuItemPayload;
  isLandedCostEnabled?: boolean;
}

/**
 * Retrieve bill readonly details entries table columns.
 */
export const useBillReadonlyEntriesTableColumns = () => {
  const { bill } = useBillDrawerContext();
  const entries = bill?.entries ?? [];
  const { featureCan } = useFeatureCan();
  const isBatchTrackingEnabled = featureCan(Features.BatchTracking);

  return React.useMemo(
    () => [
      {
        Header: intl.get('product_and_service'),
        accessor: 'item.name',
        Cell: TextOverviewTooltipCell,
        width: 150,
        className: 'item',
        disableSortBy: true,
        textOverview: true,
      },
      ...(isBatchTrackingEnabled
        ? [
            {
              Header: intl.get('batch.column.batch_number'),
              id: 'batch',
              accessor: (entry: any) => getEntryBatchAllocationsSummary(entry),
              width: 110,
              disableSortBy: true,
              textOverview: true,
            },
          ]
        : []),
      {
        Header: intl.get('description'),
        accessor: 'description',
        Cell: TextOverviewTooltipCell,
        className: 'description',
        disableSortBy: true,
        textOverview: true,
      },
      {
        Header: intl.get('quantity'),
        accessor: 'quantityFormatted',
        width: getColumnWidth(entries, 'quantityFormatted', {
          minWidth: 60,
          magicSpacing: 5,
        }),
        align: 'right',
        disableSortBy: true,
        textOverview: true,
      },
      {
        Header: intl.get('rate'),
        accessor: 'rate',
        width: getColumnWidth(entries, 'rate', {
          minWidth: 60,
          magicSpacing: 5,
        }),
        align: 'right',
        disableSortBy: true,
        textOverview: true,
      },
      {
        id: 'discount',
        Header: 'Discount',
        accessor: 'discountFormatted',
        align: 'right',
        disableSortBy: true,
        textOverview: true,
        width: getColumnWidth(entries, 'discountFormatted', {
          minWidth: 60,
          magicSpacing: 5,
        }),
      },
      {
        Header: intl.get('amount'),
        accessor: 'totalFormatted',
        width: getColumnWidth(entries, 'totalFormatted', {
          minWidth: 60,
          magicSpacing: 5,
        }),
        align: 'right',
        disableSortBy: true,
        textOverview: true,
      },
    ],
    [entries, isBatchTrackingEnabled],
  );
};

/**
 * Bill details status.
 * @returns {React.JSX}
 */
export function BillDetailsStatus({ bill }: BillDetailsStatusProps) {
  return (
    <Choose>
      <Choose.When condition={!!bill.isFullyPaid && !!bill.isOpen}>
        <StatusTag intent={Intent.SUCCESS} round={true}>
          <T id={'paid'} />
        </StatusTag>
      </Choose.When>

      <Choose.When condition={!!bill.isOpen}>
        <Choose>
          <Choose.When condition={!!bill.isOverdue}>
            <StatusTag intent={Intent.WARNING} round={true}>
              <T id={'overdue'} />
            </StatusTag>
          </Choose.When>
          <Choose.Otherwise>
            <StatusTag intent={Intent.PRIMARY} round={true}>
              <T id={'due'} />
            </StatusTag>
          </Choose.Otherwise>
        </Choose>
      </Choose.When>
      <Choose.Otherwise>
        <StatusTag round={true} minimal={true}>
          <T id={'draft'} />
        </StatusTag>
      </Choose.Otherwise>
    </Choose>
  );
}

export const BillMenuItem = ({
  payload,
  isLandedCostEnabled = false,
}: BillMenuItemProps) => {
  return (
    <Popover
      minimal={true}
      interactionKind={PopoverInteractionKind.CLICK}
      position={Position.BOTTOM_LEFT}
      modifiers={{
        offset: { options: { offset: [0, 4] } },
      }}
      content={
        <Menu>
          {isLandedCostEnabled && (
            <MenuItem
              onClick={payload.onAllocateLandedCost}
              text={<T id={'bill.allocate_landed_coast'} />}
            />
          )}
          <MenuItem
            onClick={payload.onConvert}
            text={<T id={'bill.convert_to_credit_note'} />}
          />
        </Menu>
      }
    >
      <Button
        icon={<DotsThreeIcon style={{ transform: 'rotate(90deg)' }} />}
        minimal={true}
      />
    </Popover>
  );
};

const StatusTag = styled(Tag)`
  min-width: 65px;
  text-align: center;
`;
