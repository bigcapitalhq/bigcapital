import * as moment from 'moment';
import { PlanSubscription } from './PlanSubscription';

/**
 * Builds a subscription with an open-ended local billing period by default.
 */
const buildSubscription = (
  overrides: Record<string, unknown> = {},
): PlanSubscription =>
  PlanSubscription.fromJson({
    id: 1,
    slug: 'main',
    tenantId: 1,
    planId: 1,
    startsAt: moment().subtract(1, 'day').toDate(),
    endsAt: null,
    canceledAt: null,
    stripeStatus: null,
    stripeSubscriptionId: null,
    lemonSubscriptionId: null,
    ...overrides,
  }) as PlanSubscription;

/** Covers provider statuses and billing periods independently. */
describe('PlanSubscription', () => {
  /** An open-ended self-hosted subscription has no expiry date. */
  it('keeps open-ended local subscriptions active', () => {
    const subscription = buildSubscription();
    expect(subscription.active()).toBe(true);
    expect(subscription.status()).toBe('active');
  });

  /** Legacy subscriptions expire at the end of the period. */
  it('marks an elapsed billing period inactive', () => {
    const subscription = buildSubscription({
      lemonSubscriptionId: 'legacy-1',
      endsAt: moment().subtract(1, 'day').toDate(),
    });
    expect(subscription.active()).toBe(false);
    expect(subscription.status()).toBe('inactive');
  });

  it.each([
    ['active', true, 'active'],
    ['past_due', true, 'past_due'],
    ['unpaid', false, 'past_due'],
    ['incomplete', false, 'inactive'],
    ['canceled', false, 'canceled'],
    ['unknown', false, 'inactive'],
  ])(
    'uses the Stripe status %s to determine access',
    /**
     * Only active subscriptions and payment retries grant access.
     */
    (stripeStatus, active, status) => {
      const subscription = buildSubscription({
        stripeSubscriptionId: 'sub_123',
        stripeStatus,
        endsAt: moment().add(2, 'days').toDate(),
      });
      expect(subscription.active()).toBe(active);
      expect(subscription.status()).toBe(status);
    },
  );
});
