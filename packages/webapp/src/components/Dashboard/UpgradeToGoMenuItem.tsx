import { MenuDivider, MenuItem } from '@blueprintjs/core';
import { useHistory } from 'react-router-dom';
import { FormattedMessage as T } from '@/components/FormattedMessage';
import { shouldOfferGoCheckout } from '@/containers/Subscriptions/_utils';
import { useDashboardMeta, useSubscription } from '@/hooks/query';
import {
  useInteractionView,
  useTrackInteraction,
} from '@/hooks/useTrackInteraction';

/**
 * Highlight the Go plan for Cloud organizations eligible for checkout.
 */
export function UpgradeToGoMenuItem() {
  const history = useHistory();
  const { data: dashboard } = useDashboardMeta();
  const { subscription, isSuccess } = useSubscription();

  const track = useTrackInteraction();
  const visible =
    !!dashboard?.isBigcapitalCloud &&
    isSuccess &&
    shouldOfferGoCheckout(subscription);
  useInteractionView('Upgrade prompt viewed', visible, 'go-menu');

  if (!visible) {
    return null;
  }

  /**
   * Open billing so the user can choose a monthly or annual plan.
   */
  function openBilling() {
    track('Upgrade clicked', { surface: 'go-menu' });
    history.push('/preferences/billing');
  }

  return (
    <>
      <MenuDivider />
      <MenuItem
        active
        intent="primary"
        textClassName="align-center"
        text={<T id="billing.upgrade_to_go" />}
        onClick={openBilling}
      />
    </>
  );
}
