import { AbilitySubject } from '../Roles/Roles.types';

export enum ERRORS {
  DOCUMENT_LINK_REF_INVALID = 'DOCUMENT_LINK_REF_INVALID',
  DOCUMENT_LINK_ID_INVALID = 'DOCUMENT_LINK_ID_INVALID',
  DOCUMENT_LINK_ALREADY_LINKED = 'DOCUMENT_LINK_ALREADY_LINKED',
}

/** Each entry pairs an attachable tenant model with its view permission and display number. */
export const ATTACHMENT_TARGETS = [
  ['Bill', AbilitySubject.Bill, 'billNumber'],
  ['BillPayment', AbilitySubject.PaymentMade, 'paymentNumber'],
  ['CreditNote', AbilitySubject.CreditNote, 'creditNoteNumber'],
  ['Expense', AbilitySubject.Expense, 'referenceNo'],
  ['ManualJournal', AbilitySubject.ManualJournal, 'journalNumber'],
  ['PaymentReceived', AbilitySubject.PaymentReceive, 'paymentReceiveNo'],
  ['SaleEstimate', AbilitySubject.SaleEstimate, 'estimateNumber'],
  ['SaleInvoice', AbilitySubject.SaleInvoice, 'invoiceNo'],
  ['SaleReceipt', AbilitySubject.SaleReceipt, 'receiptNumber'],
  ['VendorCredit', AbilitySubject.VendorCredit, 'vendorCreditNumber'],
] as const;
