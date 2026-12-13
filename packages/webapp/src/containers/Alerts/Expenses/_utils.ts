import { Intent } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { AppToaster } from '@/components';

interface ExpenseError {
  type: string;
}

/** Explains how to unlock an expense when an edit or deletion is rejected. */
export function showExpenseReconciliationError(errors: ExpenseError[]): void {
  const locked = errors.some(
    (error) => error.type === 'BANK_RECONCILIATION_TRANSACTION_LOCKED',
  );
  if (locked) {
    AppToaster.show({
      intent: Intent.DANGER,
      message: intl.get(
        'banking.reconciliation.error.BANK_RECONCILIATION_TRANSACTION_LOCKED',
      ),
    });
  }
}

/** Shows the reason an expense could not be deleted. */
export const handleDeleteErrors = (errors: ExpenseError[]): void => {
  showExpenseReconciliationError(errors);
  if (errors.find((e) => e.type === 'EXPENSE_HAS_ASSOCIATED_LANDED_COST')) {
    AppToaster.show({
      intent: Intent.DANGER,
      message: intl.get(
        'couldn_t_delete_expense_transaction_has_associated_located_landed_cost_transaction',
      ),
    });
  }
  if (errors.find((e) => e.type === 'CANNOT_DELETE_TRANSACTION_MATCHED')) {
    AppToaster.show({
      intent: Intent.DANGER,
      message: 'Cannot delete a transaction matched with a bank transaction.',
    });
  }
};
