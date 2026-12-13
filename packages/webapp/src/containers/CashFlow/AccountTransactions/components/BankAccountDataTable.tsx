import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { functionalUpdate } from '@tanstack/react-table';
import { useEffect, useMemo } from 'react';
import styles from './BankAccountDataTable.module.scss';
import type {
  BP_RowData,
  BP_RowSelectionState,
  BP_TableProps,
} from '@bigcapitalhq/blueprintjs-react-table';
import type { ReactElement, ReactNode } from 'react';
import { EmptyStatus, MaterialProgressBar } from '@/components';
import {
  getDashboardTableProps,
  onCellDetailClick,
  TABLE_LOADING_OPTIONS,
} from '@/components/Datatable/blueprintTable';
import { useMemorizedColumnsWidths } from '@/hooks';

interface TransactionSelection<T> {
  ids: readonly (number | string)[];
  getId: (transaction: T) => number | null | undefined;
  onChange: (ids: number[]) => void;
}

interface BankAccountDataTableProps<T extends BP_RowData> {
  tableName: string;
  columns: BP_TableProps<T>['columns'];
  data: T[];
  getRowId: (transaction: T, index: number) => string;
  rowHeight: number;
  loading: boolean;
  fetching: boolean;
  emptyMessage: ReactNode;
  selection?: TransactionSelection<T>;
  onRowClick?: (transaction: T) => void;
  renderMenu?: (row: { original: T }) => ReactElement | null;
}

// Ledger rows and the bank transactions used for bulk actions have different IDs.
function useTransactionSelection<T extends BP_RowData>({
  data,
  getRowId,
  selection,
}: BankAccountDataTableProps<T>) {
  const { ids, getId, onChange } = selection ?? {};
  const { rowSelection, selectedIds } = useMemo(() => {
    const selected = new Set(ids?.map(Number));
    const retained = new Set<number>();
    const rows: BP_RowSelectionState = {};
    if (getId && selected.size) {
      data.forEach((transaction, index) => {
        const id = getId(transaction);
        if (id == null || !selected.has(id)) return;
        rows[getRowId(transaction, index)] = true;
        retained.add(id);
      });
    }
    return { rowSelection: rows, selectedIds: [...retained] };
  }, [data, ids, getId, getRowId]);

  // Drop removed or filtered transactions from the toolbar, retaining earlier pages.
  useEffect(() => {
    if (ids && selectedIds.length !== ids.length) onChange?.(selectedIds);
  }, [ids, selectedIds, onChange]);

  const onRowSelectionChange: BP_TableProps<T>['onRowSelectionChange'] = (
    update,
  ) => {
    if (!getId || !onChange) return;
    const next = functionalUpdate(update, rowSelection);
    const selected = new Set(selectedIds);
    // Several ledger lines can link to one bank transaction. Apply only changed
    // checkboxes so unchecking any linked line clears that transaction.
    data.forEach((transaction, index) => {
      const key = getRowId(transaction, index);
      if (!!next[key] === !!rowSelection[key]) return;
      const id = getId(transaction);
      if (id == null) return;
      if (next[key]) selected.add(id);
      else selected.delete(id);
    });
    onChange([...selected]);
  };

  return { rowSelection, onRowSelectionChange };
}

export function BankAccountDataTable<T extends BP_RowData>(
  props: BankAccountDataTableProps<T>,
) {
  const {
    tableName,
    data,
    columns,
    getRowId,
    rowHeight,
    loading,
    fetching,
    selection,
    emptyMessage,
    onRowClick,
    renderMenu,
  } = props;
  const [columnSizing, setColumnSizing] = useMemorizedColumnsWidths(tableName);
  const selectionProps = useTransactionSelection(props);

  return (
    <>
      {fetching && !loading && <MaterialProgressBar />}
      <BlueprintTable<T>
        htmlProps={{ className: styles.table }}
        data={data}
        columns={columns}
        getRowId={getRowId}
        {...getDashboardTableProps(true)}
        rowHeight={rowHeight}
        autoHeight
        enableRowVirtualization
        enableGhostCells
        enableSorting={false}
        enableColumnReordering={false}
        enableRowHeader={false}
        state={{ columnSizing }}
        onColumnSizingChange={setColumnSizing}
        loadingOptions={loading ? TABLE_LOADING_OPTIONS : undefined}
        showRowSelectionCheckboxes={!!selection}
        enableRowSelection={(row) => selection?.getId(row.original) != null}
        {...selectionProps}
        getCellProps={({ row, column }) => {
          const onClick =
            onRowClick && column.accessorFn
              ? onCellDetailClick(() => onRowClick(row.original))
              : undefined;
          return {
            'data-testId':
              column.id === 'date' || column.id === 'formattedDate'
                ? 'bank-transaction-row'
                : undefined,
            className: onClick ? styles.clickable : undefined,
            onClick,
          };
        }}
        enableBodyContextMenu={!!renderMenu}
        bodyContextMenuRenderer={(context) => {
          const row = context.getTargetRow();
          return row && renderMenu?.(row);
        }}
      />
      {!loading && data.length === 0 && (
        <div className={styles.empty}>
          {typeof emptyMessage === 'string' ? (
            <EmptyStatus title={emptyMessage} />
          ) : (
            emptyMessage
          )}
        </div>
      )}
    </>
  );
}
