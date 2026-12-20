import type { SubscriptionPlanPrice } from './component/SubscriptionPlan';
import type { SubscriptionsListResponse } from '@bigcapital/sdk-ts';

export type SubscriptionDetails =
  SubscriptionsListResponse['subscriptions'][number];

/** Offer Go checkout when there is no active plan or overdue payment to manage. */
export function shouldOfferGoCheckout(subscription?: SubscriptionDetails) {
  return !subscription?.active && subscription?.status !== 'past_due';
}

/**
 * Opens Stripe directly once the session URL is ready, keeping the loading
 * state on the billing page instead of opening a blank tab during the request.
 * Falls back to the current tab when the browser blocks the popup.
 */
export function openBillingUrl(url: string): void {
  if (!url?.trim()) throw new Error('Missing billing URL');

  const tab = window.open(url, '_blank');
  if (tab) {
    tab.opener = null;
  } else {
    window.location.assign(url);
  }
}

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Formats derived Go prices in the Cloud catalog's billing currency. */
export function formatGoPrice(amount: number) {
  return usd.format(amount);
}

/** Compare annual billing with twelve payments at the applicable monthly rate. */
export function getAnnualSavings(
  monthlyAmount: number | undefined,
  annualPrice: SubscriptionPlanPrice | undefined,
) {
  if (!monthlyAmount || !annualPrice) return;
  const fullYear = monthlyAmount * 12;
  const difference = fullYear - annualPrice.amount;
  if (difference <= 0) return;

  return {
    amount: formatGoPrice(difference),
    percent: Math.round((difference / fullYear) * 100),
  };
}

/** Describes the next renewal, cancellation, or payment action. */
export function getSubscriptionStatusText(
  subscription: SubscriptionDetails,
): string {
  const { endsAtFormatted, status } = subscription;
  if (status === 'past_due') {
    return 'Payment failed. Please update your billing information.';
  }
  if (status === 'active') {
    if (subscription.cancelAtPeriodEnd) {
      return endsAtFormatted
        ? `Cancels on ${endsAtFormatted}`
        : 'Scheduled for cancellation';
    }
    return endsAtFormatted ? `Renews on ${endsAtFormatted}` : '';
  }
  if (status === 'canceled' && endsAtFormatted) {
    return subscription.ended
      ? `Expired on ${endsAtFormatted}`
      : `Expires on ${endsAtFormatted}`;
  }
  return '';
}
