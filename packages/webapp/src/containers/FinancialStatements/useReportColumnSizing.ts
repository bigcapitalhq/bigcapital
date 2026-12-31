import { useState } from 'react';
import type { BP_TableState } from '@bigcapitalhq/blueprintjs-react-table';
import type { ColumnSizingState } from '@tanstack/react-table';

/** Keeps resized widths in React state alongside any report-controlled sorting or sizing. */
export function useReportColumnSizing(state?: Partial<BP_TableState>) {
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});

  return {
    enableColumnResizing: true,
    state: { columnSizing, ...state },
    onColumnSizingChange: setColumnSizing,
  };
}
