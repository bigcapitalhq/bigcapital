import { BankFeedTable } from '../components/BankFeedTable';
import { usePendingTransactionsTableColumns } from './_hooks';
import { usePendingTransactionsContext } from './PendingTransactionsTableBoot';
import type { PendingTransactionRow } from './PendingTransactionsTableBoot';
import { getRowId } from '@/components/Datatable/blueprintTable';

/**
 * Displays the read-only pending transactions in the shared virtualized bank feed.
 */
export function PendingTransactionsDataTable() {
  // Retrieve table columns.
  const columns = usePendingTransactionsTableColumns();

  // Retrieve list context.
  const {
    pendingTransactions,
    isPendingTransactionsLoading,
    isPendingTransactionFetching,
  } = usePendingTransactionsContext();

  return (
    <BankFeedTable<PendingTransactionRow>
      feed="pending"
      columns={columns}
      data={pendingTransactions}
      getRowId={getRowId}
      loading={isPendingTransactionsLoading}
      fetching={isPendingTransactionFetching}
      noResults="There are no pending transactions in the current account."
    />
  );
}
