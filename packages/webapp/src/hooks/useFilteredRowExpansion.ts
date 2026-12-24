import { useMemo, useState } from 'react';
import type {
  BP_ExpandedRowsState,
  BP_RowData,
  BP_TableProps,
} from '@bigcapitalhq/blueprintjs-react-table';

/**
 * Expands each new filtered result set and preserves manual toggles for that
 * set. Clearing filters restores the table's own expansion state.
 * Pass a stable data array and spread the returned props onto the table.
 */
export function useFilteredRowExpansion(
  data: readonly unknown[],
  isFiltered: boolean,
): Pick<BP_TableProps<BP_RowData>, 'expandedRows' | 'onExpandedRowsChange'> {
  const result = useMemo(
    () => (isFiltered ? { data } : undefined),
    [data, isFiltered],
  );
  const [override, setOverride] = useState<{
    result: { data: readonly unknown[] };
    rows: BP_ExpandedRowsState;
  }>();

  if (!result) {
    return {};
  }
  return {
    expandedRows: override?.result === result ? override.rows : true,
    onExpandedRowsChange: (rows) => setOverride({ result, rows }),
  };
}
