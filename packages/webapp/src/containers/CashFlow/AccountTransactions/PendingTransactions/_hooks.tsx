import { useMemo } from 'react';
import {
  bankFeedReferenceColumn,
  createBankFeedColumns,
} from '../components/bankFeedColumns';
import type { PendingTransactionRow } from './PendingTransactionsTableBoot';

/**
 * Retrieves the pending account transaction columns.
 */
export function usePendingTransactionsTableColumns() {
  return useMemo(
    /**
     * Places the bank reference between the payee and the amounts.
     */
    () =>
      createBankFeedColumns<PendingTransactionRow>([bankFeedReferenceColumn]),
    [],
  );
}
