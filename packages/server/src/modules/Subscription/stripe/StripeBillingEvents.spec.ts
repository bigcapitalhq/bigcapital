import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import type Stripe from 'stripe';
import { EventTrackerService } from '@/modules/EventsTracker/EventTracker.service';
import { SubscriptionEventsTracker } from '@/modules/EventsTracker/events/SubscriptionEventsTracker';
import { WORKFLOW_EVENT } from '@/modules/EventsTracker/workflow-events';
import { PlanSubscription } from '../models/PlanSubscription';
import { CreateStripeCheckoutSessionService } from './CreateStripeCheckoutSession.service';
import {
  SUBSCRIPTION_CANCELLED,
  SUBSCRIPTION_PAYMENT_FAILED,
  SUBSCRIPTION_PAYMENT_SUCCEED,
  SUBSCRIPTION_PLAN_CHANGED,
  SUBSCRIPTION_RESUMED,
  SUBSCRIPTION_SUBSCRIBED,
} from '@/modules/EventsTracker/event-tracker';
import { StripeBillingWebhooksService } from './StripeBillingWebhooks.service';
import { SyncStripeSubscriptionService } from './SyncStripeSubscription.service';

/** Provide an isolated Objection query for each mocked system model. */
function modelWithQuery(query: object) {
  return { query: jest.fn().mockReturnValue(query) } as never;
}

/** Exercise the real billing publishers and listeners outside a signed-in request. */
describe('Stripe subscription tracking', () => {
  let moduleRef: TestingModule;
  const trackEventForTenant = jest.fn();

  /** Register the listeners with an in-memory analytics sink. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        SubscriptionEventsTracker,
        { provide: EventTrackerService, useValue: { trackEventForTenant } },
      ],
    }).compile();
    await moduleRef.init();
  });

  /** Release the Nest event listeners. */
  afterAll(async () => {
    await moduleRef.close();
  });

  /** Isolate the captures from each billing scenario. */
  beforeEach(() => {
    trackEventForTenant.mockClear();
  });

  /** Checkout records the synced plan only after Stripe supplies a usable hosted session. */
  it('distinguishes a subscription checkout from an invoice payment', async () => {
    const workflow = jest.fn();
    const emitter = new EventEmitter2();
    emitter.on(WORKFLOW_EVENT, workflow);
    const create = jest
      .fn()
      .mockResolvedValueOnce({ id: 'private-id', url: null })
      .mockResolvedValueOnce({ id: 'private-id', url: 'private-url' });
    const checkout = new CreateStripeCheckoutSessionService(
      {
        assertBillingAvailable: jest.fn(),
        getOrCreateCustomer: jest.fn().mockResolvedValue({ id: 'private' }),
        stripe: { checkout: { sessions: { create } } },
      } as never,
      {
        ensurePlanSynced: jest.fn().mockResolvedValue({ slug: 'plus' }),
      } as never,
      {
        getTenant: jest.fn().mockResolvedValue({ id: 42 }),
        getSystemUser: jest.fn().mockResolvedValue({ id: 11 }),
      } as never,
      { get: jest.fn().mockReturnValue('https://app.test') } as never,
      modelWithQuery({
        findOne: jest.fn().mockReturnThis(),
        throwIfNotFound: jest.fn().mockResolvedValue({ id: 1 }),
      }),
      modelWithQuery({ findOne: jest.fn() }),
      emitter,
    );
    await expect(checkout.execute('plus')).rejects.toThrow();
    expect(workflow).not.toHaveBeenCalled();
    await checkout.execute('plus');
    expect(workflow.mock.calls).toEqual([
      [
        {
          event: 'Checkout started',
          properties: { checkoutType: 'subscription', plan: 'plus' },
        },
      ],
    ]);
  });

  /** Simulate Objection updating the same instance as the pre-sync subscription. */
  it('tracks activation, plan changes, cancellation and resumption only on transitions', async () => {
    const previous = {
      tenantId: 42,
      slug: 'main',
      planId: 1,
      cancelAtPeriodEnd: false,
      stripeSubscriptionId: 'sub_1',
      stripeStatus: 'incomplete',
      /** Mirror the local model's access check after each provider update. */
      active() {
        return PlanSubscription.isStripeActive(this.stripeStatus);
      },
      $query: jest.fn(),
    };
    previous.$query.mockReturnValue({
      /** Match the in-place update performed by an Objection instance query. */
      patchAndFetch: (patch: object) => Object.assign(previous, patch),
    });
    const plan = { id: 1, slug: 'basic' };
    const workflow = jest.fn();
    moduleRef.get(EventEmitter2).on(WORKFLOW_EVENT, workflow);
    const sync = new SyncStripeSubscriptionService(
      moduleRef.get(EventEmitter2),
      modelWithQuery({ findOne: jest.fn().mockResolvedValue(plan) }),
      modelWithQuery({ findOne: jest.fn().mockResolvedValue(previous) }),
      modelWithQuery({
        findById: jest.fn().mockReturnThis(),
        throwIfNotFound: jest.fn().mockResolvedValue({ id: 42 }),
      }),
    );
    const subscription: Partial<Stripe.Subscription> = {
      id: 'sub_1',
      status: 'active',
      metadata: { planSlug: 'basic' },
    };
    /** Deliver the current Stripe state to the billing service. */
    const syncCurrent = () =>
      sync.syncFromStripeSubscription(42, subscription as Stripe.Subscription);
    await syncCurrent();
    plan.id = 2;
    plan.slug = 'plus';
    subscription.metadata.planSlug = 'plus';
    await syncCurrent();
    subscription.cancel_at_period_end = true;
    await syncCurrent();
    await syncCurrent();
    subscription.cancel_at_period_end = false;
    await syncCurrent();
    // A scheduled cancellation taking effect must never count as a resumption.
    subscription.cancel_at_period_end = true;
    await syncCurrent();
    subscription.status = 'past_due';
    await syncCurrent();
    expect(workflow).not.toHaveBeenCalled();
    subscription.status = 'canceled';
    subscription.cancel_at_period_end = false;
    await syncCurrent();
    await syncCurrent();

    const properties = { subscriptionSlug: 'main' };
    expect(workflow.mock.calls).toEqual([
      [
        {
          event: 'Subscription expired',
          tenantId: 42,
          properties: { ...properties, plan: 'plus' },
        },
      ],
    ]);
    expect(trackEventForTenant.mock.calls).toEqual([
      [42, { event: SUBSCRIPTION_SUBSCRIBED, properties }],
      [
        42,
        {
          event: SUBSCRIPTION_PLAN_CHANGED,
          properties: { ...properties, newPlanSlug: 'plus' },
        },
      ],
      [42, { event: SUBSCRIPTION_CANCELLED, properties }],
      [42, { event: SUBSCRIPTION_RESUMED, properties }],
      [42, { event: SUBSCRIPTION_CANCELLED, properties }],
    ]);
  });

  /** Both successful webhook types can refer to a single invoice payment. */
  it('uses one PostHog ID per paid invoice without forwarding provider data', async () => {
    const record = { $query: jest.fn().mockReturnValue({ patch: jest.fn() }) };
    const constructEvent = jest.fn();
    const billing = {
      assertBillingAvailable: jest.fn(),
      stripe: { webhooks: { constructEvent } },
    };
    const service = new StripeBillingWebhooksService(
      billing as never,
      {} as never,
      moduleRef.get(EventEmitter2),
      { get: jest.fn().mockReturnValue('secret') } as never,
      modelWithQuery({
        findOne: jest
          .fn()
          .mockResolvedValue({ ...record, tenantId: 13, slug: 'main' }),
      }),
      modelWithQuery({}),
      modelWithQuery({
        findOne: jest.fn().mockResolvedValue(undefined),
        insert: jest.fn().mockResolvedValue(record),
      }),
    );
    /** Deliver a distinct provider event for the selected invoice. */
    async function deliver(type: string, invoiceId: string) {
      constructEvent.mockReturnValueOnce({
        id: `evt_${type}_${invoiceId}`,
        type,
        data: {
          object: {
            id: invoiceId,
            subscription: 'sub_1',
            customer_email: 'private@example.com',
          },
        },
      });
      await service.handle('body', 'signature');
    }

    await deliver('invoice.payment_failed', 'in_1');
    await deliver('invoice.paid', 'in_1');
    await deliver('invoice.payment_succeeded', 'in_1');
    await deliver('invoice.paid', 'in_2');

    const properties = { subscriptionSlug: 'main' };
    const success = {
      event: SUBSCRIPTION_PAYMENT_SUCCEED,
      properties,
      uuid: expect.stringMatching(/^[a-f0-9-]{36}$/),
    };
    expect(trackEventForTenant.mock.calls).toEqual([
      [13, { event: SUBSCRIPTION_PAYMENT_FAILED, properties }],
      [13, success],
      [13, success],
      [13, success],
    ]);
    const [, paid, succeeded, nextInvoice] = trackEventForTenant.mock.calls;
    expect(paid[1].uuid).toEqual(succeeded[1].uuid);
    expect(nextInvoice[1].uuid).not.toEqual(paid[1].uuid);
  });
});
