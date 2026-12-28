import { functionalUpdate } from '@tanstack/react-table';
import { useMemo } from 'react';
import type { AccountTransactionRow } from './components';
import type {
  BP_RowSelectionState,
  BP_TableProps,
} from '@bigcapitalhq/blueprintjs-react-table';

type RegisterProps = BP_TableProps<AccountTransactionRow>;

/**
 * Distinguishes multiple ledger entries for the same posting by their original positions.
 */
function getRowId(transaction: AccountTransactionRow, index: number) {
  return `${transaction.referenceType}:${transaction.referenceId}:${index}`;
}

/**
 * Keeps the selection keyed by source transaction even when a posting spans several rows.
 */
export function useAccountTransactionSelection(
  transactions: AccountTransactionRow[],
  selectedIds: readonly (number | string)[],
  setSelectedIds: (ids: number[]) => void,
) {
  const links = useMemo(
    /**
     * Maps each selectable ledger row to the source ID used by the bulk action.
     */
    () => {
      const ids = new Map<string, number>();
      for (const [index, transaction] of transactions.entries()) {
        // Restrict bulk uncategorization to rows created from bank feed entries.
        if (
          transaction.status === 'categorized' &&
          transaction.uncategorizedTransactionId != null
        ) {
          ids.set(
            getRowId(transaction, index),
            transaction.uncategorizedTransactionId,
          );
        }
      }
      return ids;
    },
    [transactions],
  );

  const { rowSelection, selectedTransactionIds } = useMemo(
    /**
     * Selects all rows for each linked transaction still present in this account.
     */
    () => {
      const selected = new Set<number>();
      const rowSelection: BP_RowSelectionState = {};
      const requested = new Set(selectedIds.map(Number));
      for (const [key, id] of links) {
        if (requested.has(id)) {
          rowSelection[key] = true;
          selected.add(id);
        }
      }
      // Drop stale toolbar IDs after a feed entry is uncategorized or the account changes.
      return { rowSelection, selectedTransactionIds: [...selected] };
    },
    [links, selectedIds],
  );

  /**
   * Applies only changed checkboxes so either row can deselect a shared posting.
   */
  const onRowSelectionChange: RegisterProps['onRowSelectionChange'] = (
    update,
  ) => {
    const next = functionalUpdate(update, rowSelection);
    const ids = new Set(selectedTransactionIds);
    for (const [key, id] of links) {
      if (next[key] === rowSelection[key]) continue;
      if (next[key]) ids.add(id);
      else ids.delete(id);
    }
    setSelectedIds([...ids]);
  };

  /**
   * Disables checkboxes for manual entries and matches.
   */
  const enableRowSelection: RegisterProps['enableRowSelection'] = (row) =>
    links.has(row.id);

  return {
    getRowId,
    enableRowSelection,
    rowSelection,
    onRowSelectionChange,
    selectedTransactionIds,
  };
}
