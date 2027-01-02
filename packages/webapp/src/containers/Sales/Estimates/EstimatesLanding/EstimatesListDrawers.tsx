import { DRAWERS } from '@/constants/drawers';
import { index as EstimateDetailDrawer } from '@/containers/Drawers/EstimateDetailDrawer';

/** Mounts the list's detail drawer alongside the dashboard's shared mail drawer. */
export function EstimatesListDrawers() {
  return <EstimateDetailDrawer name={DRAWERS.ESTIMATE_DETAILS} />;
}
