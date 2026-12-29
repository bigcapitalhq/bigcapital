import intl from 'react-intl-universal';
import type { AttachmentDocument } from '@bigcapital/sdk-ts';

const categoryLabels: Record<string, string> = {
  Bill: 'resource_bill_singular',
  BillPayment: 'resource_payment_made_singular',
  CreditNote: 'resource_credit_note_singular',
  Expense: 'resource_expense_singular',
  ManualJournal: 'resource_manual_journal_singular',
  PaymentReceived: 'resource_payment_received_singular',
  SaleEstimate: 'resource_estimate_singular',
  SaleInvoice: 'resource_invoice_singular',
  SaleReceipt: 'resource_receipt_singular',
  VendorCredit: 'resource_vendor_credit_singular',
};

/**
 * Use the original reference for a newly supported type.
 */
export function transactionLabel(ref: string): string {
  return categoryLabels[ref] ? intl.get(categoryLabels[ref]) : ref;
}

/**
 * Describe each linked transaction type once, even when several records share a file.
 */
export function documentCategory({ modelRefs }: AttachmentDocument): string {
  return (
    modelRefs.map(transactionLabel).join(', ') ||
    intl.get('documents.uncategorized')
  );
}
