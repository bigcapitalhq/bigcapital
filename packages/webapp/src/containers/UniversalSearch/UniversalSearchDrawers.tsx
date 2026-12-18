import { DRAWERS } from '@/constants/drawers';
import { index as BillDrawer } from '@/containers/Drawers/BillDrawer';
import { index as CreditNoteDetailDrawer } from '@/containers/Drawers/CreditNoteDetailDrawer';
import { index as EstimateDetailDrawer } from '@/containers/Drawers/EstimateDetailDrawer';
import { index as InvoiceDetailDrawer } from '@/containers/Drawers/InvoiceDetailDrawer';
import { index as ItemDetailDrawer } from '@/containers/Drawers/ItemDetailDrawer';
import { index as ManualJournalDrawer } from '@/containers/Drawers/ManualJournalDrawer';
import { index as PaymentMadeDetailDrawer } from '@/containers/Drawers/PaymentMadeDetailDrawer';
import { index as PaymentReceiveDetailDrawer } from '@/containers/Drawers/PaymentReceiveDetailDrawer';
import { index as ReceiptDetailDrawer } from '@/containers/Drawers/ReceiptDetailDrawer';
import { index as VendorCreditDetailDrawer } from '@/containers/Drawers/VendorCreditDetailDrawer';

/**
 * Mounts the detail drawers that Quick find opens, so a search result opens
 * from any page, not only from the page that mounts the drawer itself.
 * Customer and vendor details are already mounted by the global
 * `DrawersContainer`.
 */
export function UniversalSearchDrawers() {
  return (
    <>
      <ItemDetailDrawer name={DRAWERS.ITEM_DETAILS} />
      <InvoiceDetailDrawer name={DRAWERS.INVOICE_DETAILS} />
      <ReceiptDetailDrawer name={DRAWERS.RECEIPT_DETAILS} />
      <EstimateDetailDrawer name={DRAWERS.ESTIMATE_DETAILS} />
      <BillDrawer name={DRAWERS.BILL_DETAILS} />
      <PaymentReceiveDetailDrawer name={DRAWERS.PAYMENT_RECEIVED_DETAILS} />
      <PaymentMadeDetailDrawer name={DRAWERS.PAYMENT_MADE_DETAILS} />
      <ManualJournalDrawer name={DRAWERS.JOURNAL_DETAILS} />
      <CreditNoteDetailDrawer name={DRAWERS.CREDIT_NOTE_DETAILS} />
      <VendorCreditDetailDrawer name={DRAWERS.VENDOR_CREDIT_DETAILS} />
    </>
  );
}
