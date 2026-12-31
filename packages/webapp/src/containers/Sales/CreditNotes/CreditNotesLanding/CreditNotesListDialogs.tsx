import { DialogsName } from '@/constants/dialogs';
import { CreditNoteBulkDeleteDialog } from '@/containers/Dialogs/CreditNotes/CreditNoteBulkDeleteDialog';

export function CreditNotesListDialogs() {
  return (
    <>
      <CreditNoteBulkDeleteDialog
        dialogName={DialogsName.CreditNoteBulkDelete}
      />
    </>
  );
}
