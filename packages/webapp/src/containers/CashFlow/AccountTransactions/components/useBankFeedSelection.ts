import { useMemo } from 'react';
import {
  getRowId,
  useTableRowSelection,
} from '@/components/Datatable/blueprintTable';

/**
 * Keeps bulk exclude and restore actions synchronized with the currently loaded rows.
 */
export function useBankFeedSelection(
  data: readonly { id: number }[],
  selectedIds: readonly (number | string)[],
  setSelectedIds: (ids: number[]) => void,
) {
  const availableIds = useMemo(
    /**
     * Indexes the currently loaded transactions once per page change.
     */
    () => new Set(data.map(getRowId)),
    [data],
  );
  const selectedTransactionIds = useMemo(
    /**
     * Keeps only loaded transactions in the numeric bulk selection.
     */
    () => {
      const ids: number[] = [];
      for (const id of selectedIds) {
        if (availableIds.has(String(id))) ids.push(Number(id));
      }
      return ids;
    },
    [availableIds, selectedIds],
  );

  // Drop stale IDs from the toolbar and checkboxes in the same render.
  const selection = useTableRowSelection(
    selectedTransactionIds,
    setSelectedIds,
  );
  return { ...selection, selectedTransactionIds };
}
