import { DialogsName } from '@/constants/dialogs';
import { PaymentReceivedBulkDeleteDialog } from '@/containers/Dialogs/PaymentsReceived/PaymentReceivedBulkDeleteDialog';

export function PaymentsReceivedListDialogs() {
  return (
    <>
      <PaymentReceivedBulkDeleteDialog
        dialogName={DialogsName.PaymentReceivedBulkDelete}
      />
    </>
  );
}
