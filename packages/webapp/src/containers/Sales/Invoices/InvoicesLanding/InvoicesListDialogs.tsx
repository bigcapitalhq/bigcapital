import { DialogsName } from '@/constants/dialogs';
import { InvoiceBulkDeleteDialog } from '@/containers/Dialogs/Invoices/InvoiceBulkDeleteDialog';

export function InvoicesListDialogs() {
  return (
    <>
      <InvoiceBulkDeleteDialog dialogName={DialogsName.InvoiceBulkDelete} />
    </>
  );
}
