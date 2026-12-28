import { Intent } from '@blueprintjs/core';
import type { ApiError } from 'openapi-typescript-fetch';
import { AppToaster } from '@/components/AppToaster';

/**
 * Identifies a rejected change to an entry on a completed bank statement.
 */
export function isReconciliationLockError(error: unknown): boolean {
  const { status, data } = (error as ApiError) ?? {};
  return (
    status === 400 &&
    Array.isArray(data?.errors) &&
    data.errors.some(
      (entry: { type?: string }) =>
        entry?.type === 'BANK_RECONCILIATION_TRANSACTION_LOCKED',
    )
  );
}

/**
 * Shows the original failure unless the API handler already explained the lock.
 */
export function showTransactionError(error: Error): void {
  if (isReconciliationLockError(error)) return;
  AppToaster.show({ message: error.message, intent: Intent.DANGER });
}
