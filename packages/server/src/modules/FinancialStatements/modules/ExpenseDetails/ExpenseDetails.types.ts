import type { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';

export interface ExpenseEntry
  extends Pick<
    AccountTransaction,
    | 'id'
    | 'date'
    | 'referenceId'
    | 'referenceType'
    | 'transactionNumber'
    | 'referenceNumber'
    | 'transactionType'
    | 'debit'
    | 'credit'
  > {
  category: string;
  paidThrough: string | null;
}
