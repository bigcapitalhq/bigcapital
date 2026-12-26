import { ACCOUNT_TYPE } from '@/constants/accounts';

/** Restricts cash accounts to cash on delivery at both setup and approval. */
export function acceptsPaymentAccount(
  method: string,
  accountType: string,
): boolean {
  return (
    accountType === ACCOUNT_TYPE.BANK ||
    (method === 'cod' && accountType === ACCOUNT_TYPE.CASH)
  );
}

/** Uses the immutable channel and order reference when a cash sale has no receipt ID. */
export function paymentReference(
  order: { method: string; transactionId: string },
  invoiceReference: string,
): string {
  return order.method === 'cod' && order.transactionId === ''
    ? invoiceReference + ' COD'
    : order.transactionId;
}
