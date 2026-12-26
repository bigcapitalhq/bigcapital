import { DialogsName } from '@/constants/dialogs';
import { EstimateBulkDeleteDialog } from '@/containers/Dialogs/Estimates/EstimateBulkDeleteDialog';

export function EstimatesListDialogs() {
  return (
    <>
      <EstimateBulkDeleteDialog dialogName={DialogsName.EstimateBulkDelete} />
    </>
  );
}
