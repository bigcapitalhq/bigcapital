import { RecognizedTransactionsTable } from '../RecognizedTransactions/RecognizedTransactionsTable';
import { RecognizedTransactionsTableBoot } from '../RecognizedTransactions/RecognizedTransactionsTableBoot';

/**
 * Supplies rule matches to the recognized bank feed.
 */
export function AccountRecognizedTransactions() {
  return (
    <RecognizedTransactionsTableBoot>
      <RecognizedTransactionsTable />
    </RecognizedTransactionsTableBoot>
  );
}
