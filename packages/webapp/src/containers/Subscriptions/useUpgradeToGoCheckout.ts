import { Intent } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { openBillingUrl } from './_utils';
import type { SubscriptionPlanPrice } from './component/SubscriptionPlan';
import { AppToaster } from '@/components';
import { useCreateSubscriptionCheckoutSession } from '@/hooks/query/subscription';

/**
 * Starts a Stripe Checkout session for the selected Go billing cycle.
 * Shared by new subscribers and organizations upgrading to Go.
 */
export function useUpgradeToGoCheckout(price?: SubscriptionPlanPrice) {
  const { mutateAsync: createCheckoutSession, isPending } =
    useCreateSubscriptionCheckoutSession();

  /**
   * Keep the button loading until Stripe provides the checkout URL.
   */
  async function upgrade() {
    if (!price || isPending) return;

    try {
      const { url } = await createCheckoutSession({ planSlug: price.slug });
      openBillingUrl(url);
    } catch {
      AppToaster.show({
        message: intl.get('billing.checkout.error'),
        intent: Intent.DANGER,
      });
    }
  }

  return { upgrade, isPending };
}
