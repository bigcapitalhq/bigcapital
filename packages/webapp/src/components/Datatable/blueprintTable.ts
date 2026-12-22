import { TableLoadingOption } from '@bigcapitalhq/blueprintjs-react-table';
import { functionalUpdate } from '@tanstack/react-table';
import { useMemo } from 'react';
import type { BP_RowSelectionState } from '@bigcapitalhq/blueprintjs-react-table';
import type { Updater } from '@tanstack/react-table';
import type { MouseEvent } from 'react';

export const TABLE_LOADING_OPTIONS = [
  TableLoadingOption.CELLS,
  TableLoadingOption.COLUMN_HEADERS,
  TableLoadingOption.ROW_HEADERS,
];

export const getRowId = (record: { id: number }) => String(record.id);

export const DASHBOARD_ROW_EXPANDER_ICON_PROPS = {
  size: 16,
  color: 'var(--color-gray3)',
};

export const getDashboardTableProps = (compact: boolean) => ({
  rowHeight: compact ? 40 : 48,
  rowSelectionColumnWidth: 42,
  enableCopyOnSelect: true,
  enableRowHover: true,
  enableCellHover: true,
  rowExpanderIconProps: DASHBOARD_ROW_EXPANDER_ICON_PROPS,
});

export const onCellDetailClick =
  (openDetails: () => void) => (event: MouseEvent) => {
    if (!event.shiftKey && !event.ctrlKey && !event.metaKey) {
      openDetails();
    }
  };

export function useTableRowSelection(
  selectedIds: readonly number[],
  setSelectedIds: (ids: number[]) => void,
) {
  const rowSelection = useMemo<BP_RowSelectionState>(
    () => Object.fromEntries(selectedIds.map((id) => [id, true])),
    [selectedIds],
  );

  const onRowSelectionChange = (update: Updater<BP_RowSelectionState>) => {
    const selection = functionalUpdate(update, rowSelection);
    setSelectedIds(
      Object.keys(selection)
        .filter((id) => selection[id])
        .map(Number),
    );
  };

  return { rowSelection, onRowSelectionChange };
}
