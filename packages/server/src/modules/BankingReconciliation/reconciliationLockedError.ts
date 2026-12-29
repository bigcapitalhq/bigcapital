import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from './constants';

/**
 * Identifies the completed statement that prevents a posting from changing.
 */
export function reconciliationLockedError(reconciliationId: number) {
  return new ServiceError(
    ERRORS.BANK_RECONCILIATION_TRANSACTION_LOCKED,
    'This transaction belongs to a completed reconciliation. Undo the reconciliation before editing or deleting it.',
    { reconciliationId },
  );
}
