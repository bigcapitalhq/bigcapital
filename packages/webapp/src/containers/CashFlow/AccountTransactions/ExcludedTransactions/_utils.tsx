import { useMemo } from 'react';
import { createBankFeedColumns } from '../components/bankFeedColumns';
import type { ExcludedBankTransactionsListPage } from '@bigcapital/sdk-ts';

export type ExcludedTransactionRow = NonNullable<
  ExcludedBankTransactionsListPage['data']
>[number] & {
  // `id` is sent by the runtime but not declared on the SDK DTO.
  id: number;
};

/**
 * Retrieves the excluded transactions table columns.
 */
export function useExcludedTransactionsColumns() {
  return useMemo(
    /**
     * Uses just the common bank feed details and amounts.
     */
    () => createBankFeedColumns<ExcludedTransactionRow>(),
    [],
  );
}
