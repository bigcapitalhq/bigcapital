import type { TransactionsLockingChange } from '@/modules/TransactionsLocking/types/TransactionsLocking.types';

/**
 * Keep the audit details for each locking operation consistent across editions.
 */
export function transactionsLockingMetadata(
  payload: TransactionsLockingChange,
) {
  const { module } = payload;
  if ('transactionLockingDTO' in payload) {
    return { module, lockToDate: payload.transactionLockingDTO.lockToDate };
  }
  if ('cancelLockingDTO' in payload) {
    return { module, cancelReason: payload.cancelLockingDTO.reason };
  }
  if ('partialTransactionLockingDTO' in payload) {
    const { unlockFromDate, unlockToDate } =
      payload.partialTransactionLockingDTO;
    return { module, unlockFromDate, unlockToDate };
  }
  return { module, partialUnlockCanceled: true };
}
