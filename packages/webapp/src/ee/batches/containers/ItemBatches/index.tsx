import {
  Button,
  HTMLSelect,
  Intent,
  Menu,
  MenuItem,
  Popover,
} from '@blueprintjs/core';
import { PencilIcon, TrashIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import type { Batch } from '@/ee/batches/hooks/query/queries';
import {
  Card,
  DataTable,
  FormatDate,
  FormatNumberCell,
  FormattedMessage as T,
  TableSkeletonRows,
} from '@/components';
import { Features, TableStyle } from '@/constants';
import { useItemDetailDrawerContext } from '@/containers/Drawers/ItemDetailDrawer/ItemDetailDrawerProvider';
import { BatchFormPopover, BatchStatusTag } from '@/ee/batches/components';
import { useDeleteBatch, useBatches } from '@/ee/batches/hooks/query';
import { useWarehouses } from '@/hooks/query/warehouses/queries';
import { useFeatureCan } from '@/hooks/state';

/**
 * Renders the batch date or a dash when the date is empty.
 */
function OptionalDateCell({ value }: { value?: string | null }) {
  return value ? <FormatDate value={value} /> : <span>-</span>;
}

/**
 * Item batches table columns.
 */
function useItemBatchesColumns() {
  return React.useMemo(
    () => [
      {
        id: 'batch_number',
        accessor: 'batchNumber',
        Header: intl.get('batch.column.batch_number'),
        width: 140,
      },
      {
        id: 'batch_ref',
        accessor: 'batchRef',
        Header: intl.get('batch.column.batch_ref'),
        width: 120,
      },
      {
        id: 'manufactured_date',
        accessor: 'manufacturedDate',
        Header: intl.get('batch.column.manufactured_date'),
        Cell: OptionalDateCell,
        width: 120,
      },
      {
        id: 'expiry_date',
        accessor: 'expiryDate',
        Header: intl.get('batch.column.expiry_date'),
        Cell: OptionalDateCell,
        width: 120,
      },
      {
        id: 'quantity_on_hand',
        accessor: 'quantityOnHand',
        Header: intl.get('batch.column.quantity_on_hand'),
        Cell: FormatNumberCell,
        align: 'right',
        width: 100,
      },
      {
        id: 'status',
        accessor: ({ status }: Batch) => <BatchStatusTag status={status} />,
        Header: intl.get('batch.column.status'),
        width: 110,
      },
      {
        id: 'actions',
        accessor: 'actions',
        Header: '',
        Cell: BatchActionsCell,
        width: 60,
        align: 'center',
      },
    ],
    [],
  );
}

/**
 * Batch row actions cell.
 */
function BatchActionsCell({ row: { original } }: { row: { original: Batch } }) {
  const { mutateAsync: deleteBatch, isPending } = useDeleteBatch();
  const [isOpen, setIsOpen] = React.useState(false);

  const handleDelete = async () => {
    await deleteBatch(original.id);
    setIsOpen(false);
  };

  return (
    <div className={'batch-actions'}>
      <BatchFormPopover
        itemId={original.itemId}
        batch={original}
        buttonProps={{ minimal: true, icon: <PencilIcon /> }}
        buttonText={<span className={'visually-hidden'}>Edit</span>}
        popoverClassName={'batch-form-popover-wrapper'}
      />
      <Popover
        isOpen={isOpen}
        onInteraction={(nextOpenState) => setIsOpen(nextOpenState)}
        placement={'left-start'}
        content={
          <Menu>
            <MenuItem
              intent={Intent.DANGER}
              text={<T id={'batch.action.confirm_delete'} />}
              onClick={handleDelete}
              disabled={isPending}
            />
            <MenuItem
              text={<T id={'cancel'} />}
              onClick={() => setIsOpen(false)}
            />
          </Menu>
        }
      >
        <Button minimal={true} icon={<TrashIcon />} disabled={isPending} />
      </Popover>
    </div>
  );
}

/**
 * Item batches tab content.
 */
export function ItemBatchesTable() {
  const { itemId, item } = useItemDetailDrawerContext();
  const columns = useItemBatchesColumns();
  const [warehouseId, setWarehouseId] = React.useState<number>();
  const { featureCan } = useFeatureCan();
  const multiWarehouse = featureCan(Features.Warehouses);
  const { data: warehouses } = useWarehouses({}, { enabled: multiWarehouse });
  const {
    data: batches,
    isLoading,
    isFetching,
  } = useBatches(
    {
      itemId: Number(itemId),
      warehouseId: multiWarehouse ? warehouseId : undefined,
    },
    { enabled: !!itemId },
  );

  return (
    <Card>
      <div className={'batch-tab__header'}>
        <div>
          <h4>
            <T id={'batch.tab.title'} />
          </h4>
          <p className={'batch-tab__description'}>
            <T id={'batch.tab.description'} />
          </p>
        </div>
        {multiWarehouse && (
          <label>
            <T id="warehouse" />{' '}
            <HTMLSelect
              value={warehouseId ?? ''}
              onChange={(event) =>
                setWarehouseId(Number(event.currentTarget.value) || undefined)
              }
            >
              <option value="">{intl.get('all')}</option>
              {warehouses?.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </option>
              ))}
            </HTMLSelect>
          </label>
        )}
        {item?.type === 'inventory' && (
          <BatchFormPopover
            openingWarehouseId={multiWarehouse ? warehouseId : undefined}
            itemId={itemId as number}
            buttonText={<T id={'batch.tab.new_batch'} />}
            buttonProps={{ intent: Intent.PRIMARY, small: false }}
          />
        )}
      </div>

      <DataTable
        columns={columns}
        data={batches?.results ?? []}
        headerLoading={isLoading}
        progressBarLoading={isFetching}
        TableLoadingRenderer={TableSkeletonRows}
        styleName={TableStyle.Constrant}
      />
    </Card>
  );
}
