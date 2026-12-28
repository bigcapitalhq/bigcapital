import intl from 'react-intl-universal';
import type { SubscriptionPlanPrice } from './component/SubscriptionPlan';
import type { SubscriptionsListResponse } from '@bigcapital/sdk-ts';

export type SubscriptionDetails =
  SubscriptionsListResponse['subscriptions'][number];

/**
 * Offer Go checkout when there is no active plan or overdue payment to manage.
 */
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

/**
 * Display the actual billing currency using the active application's locale.
 */
function formatPrice(amount: number, currency: string) {
  return new Intl.NumberFormat(intl.getInitOptions().currentLocale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Format Go prices and savings in the Cloud catalog's billing currency.
 */
export function formatGoPrice(amount: number) {
  return formatPrice(amount, 'USD');
}

/**
 * Keep legacy subscribers' own currency and fall back to the provider's display price.
 */
export function formatSubscriptionPrice(subscription: SubscriptionDetails) {
  const { planPrice, planPriceCurrency, planPriceFormatted } = subscription;
  if (planPrice == null || !planPriceCurrency) return planPriceFormatted;
  return formatPrice(planPrice, planPriceCurrency);
}

/**
 * Localize the entire recurring price so each language controls the unit and order.
 */
export function formatRecurringPrice(amount: string, period: string) {
  if (period === 'year') return intl.get('billing.price_year', { amount });
  if (period === 'month') return intl.get('billing.price_month', { amount });
  return amount;
}

/**
 * Format the billing date without shifting midnight timestamps to the previous day.
 */
export function formatSubscriptionEndDate(subscription: SubscriptionDetails) {
  const { endsAt, endsAtFormatted } = subscription;
  if (!endsAt) return endsAtFormatted;
  const date = new Date(endsAt);
  if (Number.isNaN(date.getTime())) return endsAtFormatted;
  return new Intl.DateTimeFormat(intl.getInitOptions().currentLocale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * Compare annual billing with twelve payments at the applicable monthly rate.
 */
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

/**
 * Describes the next renewal, cancellation, or payment action.
 */
export function getSubscriptionStatusText(
  subscription: SubscriptionDetails,
): string {
  const { status } = subscription;
  const date = formatSubscriptionEndDate(subscription);
  if (status === 'past_due') {
    return intl.get('billing.payment_failed');
  }
  if (status === 'active') {
    if (subscription.cancelAtPeriodEnd) {
      return date
        ? intl.get('billing.cancels_on', { date })
        : intl.get('billing.cancellation_scheduled');
    }
    return date ? intl.get('billing.renews_on', { date }) : '';
  }
  if (status === 'canceled' && date) {
    return subscription.ended
      ? intl.get('billing.expired_on', { date })
      : intl.get('billing.expires_on', { date });
  }
  return '';
}
