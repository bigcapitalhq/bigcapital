import { PendingTransactionsDataTable } from './PendingTransactionsTable';
import { PendingTransactionsBoot } from './PendingTransactionsTableBoot';

/**
 * Supplies the pending bank feed with transactions for the current account.
 */
export function PendingTransactions() {
  return (
    <PendingTransactionsBoot>
      <PendingTransactionsDataTable />
    </PendingTransactionsBoot>
  );
}
