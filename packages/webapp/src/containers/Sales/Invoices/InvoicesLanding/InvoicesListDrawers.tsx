import { DRAWERS } from '@/constants/drawers';
import { index as InvoiceDetailDrawer } from '@/containers/Drawers/InvoiceDetailDrawer';

/** Mounts the list's invoice details drawer alongside the dashboard's shared mail drawer. */
export function InvoicesListDrawers() {
  return <InvoiceDetailDrawer name={DRAWERS.INVOICE_DETAILS} />;
}
