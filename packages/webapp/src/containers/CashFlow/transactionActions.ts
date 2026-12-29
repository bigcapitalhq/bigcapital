import { Intent } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import type { ApiError } from 'openapi-typescript-fetch';
import { AppToaster } from '@/components';
import { useUnmatchMatchedUncategorizedTransaction } from '@/hooks/query/banking';
import { isReconciliationLockError } from '@/utils/transaction-errors';

const transactionErrors: Record<string, string> = {
  CANNOT_DELETE_TRANSACTION_CONVERTED_FROM_UNCATEGORIZED:
    'cash_flow_transaction.delete.categorized',
  CANNOT_DELETE_TRANSACTION_MATCHED: 'cash_flow_transaction.delete.matched',
};

/**
 * Explains why a bank transaction could not be changed from the list or drawer.
 */
export function showBankTransactionError(error: unknown) {
  const errors = (error as ApiError | undefined)?.data?.errors;
  const type = Array.isArray(errors) ? errors[0]?.type : undefined;

  // The global API handler already explains period and reconciliation locks.
  if (type === 'TRANSACTIONS_DATE_LOCKED' || isReconciliationLockError(error))
    return;

  AppToaster.show({
    message: intl.get(transactionErrors[type] ?? 'ops_something_went_wrong'),
    intent: Intent.DANGER,
  });
}

/**
 * Removes a bank feed match while keeping the original accounting transaction.
 */
export function useUnmatchBankTransaction() {
  const { mutateAsync, isPending } =
    useUnmatchMatchedUncategorizedTransaction();

  /**
   * Reports the result of unlinking the selected feed entry.
   */
  async function unmatch(id: number) {
    try {
      await mutateAsync({ id });
      AppToaster.show({
        message: intl.get('cash_flow_transaction.unmatched'),
        intent: Intent.SUCCESS,
      });
    } catch (error) {
      showBankTransactionError(error);
    }
  }

  return { unmatch, isPending };
}
