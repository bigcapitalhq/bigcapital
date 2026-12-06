import { DRAWERS } from '@/constants/drawers';
import { index as BillDrawer } from '@/containers/Drawers/BillDrawer';

export function BillsListDrawers() {
  return (
    <>
      <BillDrawer name={DRAWERS.BILL_DETAILS} />
    </>
  );
}
