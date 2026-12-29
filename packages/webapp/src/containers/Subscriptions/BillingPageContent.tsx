import { Intent, Spinner } from '@blueprintjs/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import intl from 'react-intl-universal';
import { useHistory, useLocation } from 'react-router-dom';
import { useBillingPageBoot } from './BillingPageBoot';
import styles from './BillingPageContent.module.scss';
import { Subscription } from './BillingSubscription';
import type { SubscriptionsListResponse } from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components';
import {
  subscriptionKeys,
  useSyncStripeCheckoutSession,
} from '@/hooks/query/subscription';

/**
 * Shows the organization's current subscription or the option to subscribe.
 */
export function BillingPageContent() {
  const { isLoading } = useBillingPageBoot();
  const location = useLocation();
  const history = useHistory();
  const queryClient = useQueryClient();
  const { mutateAsync: syncCheckoutSession, isPending } =
    useSyncStripeCheckoutSession();

  /**
   * Process Stripe's return parameters on the first visit only.
   */
  function handleCheckoutReturn() {
    /**
     * Refresh billing after returning from Stripe and verify activation before announcing it.
     */
    async function confirmCheckout(sessionId: string | null) {
      try {
        if (sessionId) {
          await syncCheckoutSession({ sessionId });
        } else {
          await queryClient.invalidateQueries({
            queryKey: subscriptionKeys.all(),
          });
        }
        const data = queryClient.getQueryData<SubscriptionsListResponse>(
          subscriptionKeys.list(),
        );
        const active = data?.subscriptions.some(
          /**
           * Require an active main subscription before reporting success.
           */
          (subscription) =>
            subscription.slug === 'main' && subscription.status === 'active',
        );
        if (active) {
          AppToaster.show({
            message: intl.get('billing.checkout.activated'),
            intent: Intent.SUCCESS,
          });
          return;
        }
      } catch {
        // Stripe may still be processing the subscription when checkout returns.
      }
      AppToaster.show({
        message: intl.get('billing.checkout.processing'),
        intent: Intent.WARNING,
      });
    }

    const params = new URLSearchParams(location.search);
    const checkout = params.get('checkout');
    if (!checkout) return;

    // Remove the Stripe return parameters so a refresh does not replay them.
    history.replace({ pathname: location.pathname });

    if (checkout === 'cancel') {
      AppToaster.show({
        message: intl.get('billing.checkout.canceled'),
        intent: Intent.NONE,
      });
    } else if (checkout === 'success') {
      void confirmCheckout(params.get('session_id'));
    }
  }
  useEffect(handleCheckoutReturn, [
    location.search,
    location.pathname,
    history,
    queryClient,
    syncCheckoutSession,
  ]);

  return (
    <div className={styles.root}>
      {isLoading || isPending ? (
        <Spinner size={30} aria-label={intl.get('billing.checkout.loading')} />
      ) : (
        <Subscription />
      )}
    </div>
  );
}
