import { MenuDivider, MenuItem } from '@blueprintjs/core';
import { useHistory } from 'react-router-dom';
import { FormattedMessage as T } from '@/components/FormattedMessage';
import { shouldOfferGoCheckout } from '@/containers/Subscriptions/_utils';
import { useDashboardMeta, useSubscription } from '@/hooks/query';

/**
 * Highlight the Go plan for Cloud organizations eligible for checkout.
 */
export function UpgradeToGoMenuItem() {
  const history = useHistory();
  const { data: dashboard } = useDashboardMeta();
  const { subscription, isSuccess } = useSubscription();

  if (
    !dashboard?.isBigcapitalCloud ||
    !isSuccess ||
    !shouldOfferGoCheckout(subscription)
  ) {
    return null;
  }

  /**
   * Open billing so the user can choose a monthly or annual plan.
   */
  function openBilling() {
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
