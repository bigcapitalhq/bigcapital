import { ConfigService } from '@nestjs/config';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import type Stripe from 'stripe';
import { EventTrackerService } from '@/modules/EventsTracker/EventTracker.service';
import { SubscriptionEventsTracker } from '@/modules/EventsTracker/events/SubscriptionEventsTracker';
import { WORKFLOW_EVENT } from '@/modules/EventsTracker/workflow-events';
import {
  SUBSCRIPTION_CANCELLED,
  SUBSCRIPTION_PAYMENT_FAILED,
  SUBSCRIPTION_PAYMENT_SUCCEED,
  SUBSCRIPTION_PLAN_CHANGED,
  SUBSCRIPTION_RESUMED,
  SUBSCRIPTION_SUBSCRIBED,
} from '@/modules/EventsTracker/event-tracker';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { Plan } from '../models/Plan';
import { PlanSubscription } from '../models/PlanSubscription';
import { CreateStripeCheckoutSessionService } from './CreateStripeCheckoutSession.service';
import { StripeBillingService } from './StripeBillingService';
import { StripeBillingWebhooksService } from './StripeBillingWebhooks.service';
import { StripePlanSyncService } from './StripePlanSyncService';
import { SyncStripeSubscriptionService } from './SyncStripeSubscription.service';

/**
 * Provide an isolated Objection query for each mocked system model.
 */
function modelWithQuery(query: object) {
  return { query: jest.fn().mockReturnValue(query) } as never;
}

/** Exercise the real billing publishers and listeners outside a signed-in request. */
describe('Stripe subscription tracking', () => {
  let moduleRef: TestingModule;
  const trackEventForTenant = jest.fn();
  const workflow = jest.fn();
  const createSession = jest.fn();
  const plan = { slug: 'go-monthly', stripePriceId: 'price_private' };
  const session = {
    id: 'cs_private',
    mode: 'subscription',
    url: 'https://checkout.stripe.com/private',
    customer: 'cus_private',
    customer_email: 'private@example.com',
    metadata: { tenantId: '42', planSlug: plan.slug, userId: '7' },
  } satisfies Partial<Stripe.Checkout.Session>;

  /** Register the listeners with an in-memory analytics sink. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        SubscriptionEventsTracker,
        { provide: EventTrackerService, useValue: { trackEventForTenant } },
        CreateStripeCheckoutSessionService,
        {
          provide: StripeBillingService,
          useValue: {
            assertBillingAvailable: jest.fn(),
            getOrCreateCustomer: jest
              .fn()
              .mockResolvedValue({ id: session.customer }),
            stripe: { checkout: { sessions: { create: createSession } } },
          },
        },
        {
          provide: StripePlanSyncService,
          useValue: { ensurePlanSynced: jest.fn().mockResolvedValue(plan) },
        },
        {
          provide: TenancyContext,
          useValue: {
            getTenant: jest.fn().mockResolvedValue({ id: 42 }),
            getSystemUser: jest.fn().mockResolvedValue({ id: 7 }),
          },
        },
        {
          provide: ConfigService,
          useValue: new ConfigService({
            app: { baseUrl: 'https://example.com' },
          }),
        },
        {
          provide: Plan.name,
          useValue: modelWithQuery({
            findOne: jest.fn().mockReturnThis(),
            throwIfNotFound: jest.fn().mockResolvedValue(plan),
          }),
        },
        {
          provide: PlanSubscription.name,
          useValue: modelWithQuery({ findOne: jest.fn() }),
        },
      ],
    }).compile();
    await moduleRef.init();
    moduleRef.get(EventEmitter2).on(WORKFLOW_EVENT, workflow);
  });

  /** Release the Nest event listeners. */
  afterAll(async () => {
    await moduleRef.close();
  });

  /** Isolate the captures from each billing scenario. */
  beforeEach(() => {
    trackEventForTenant.mockClear();
    workflow.mockClear();
  });

  /** Simulate Objection updating the same instance as the pre-sync subscription. */
  it('tracks activation, plan changes, cancellation, resumption and expiry only on transitions', async () => {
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
      /**
       * Match the in-place update performed by an Objection instance query.
       */
      patchAndFetch: (patch: object) => Object.assign(previous, patch),
    });
    const plan = { id: 1, slug: 'basic' };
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
    /**
     * Deliver the current Stripe state to the billing service.
     */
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

  /**
   * Simulate verified Stripe events through the real webhook dispatch and event listeners.
   */
  function billingWebhooks() {
    const record = { $query: jest.fn().mockReturnValue({ patch: jest.fn() }) };
    const constructEvent = jest.fn();
    const retrieve = jest.fn().mockResolvedValue({ id: 'sub_1' });
    const syncFromStripeSubscription = jest.fn();
    const findTenant = jest.fn();
    const findEvent = jest.fn();
    const billing = {
      assertBillingAvailable: jest.fn(),
      stripe: { webhooks: { constructEvent }, subscriptions: { retrieve } },
    };
    const service = new StripeBillingWebhooksService(
      billing as never,
      { syncFromStripeSubscription } as never,
      moduleRef.get(EventEmitter2),
      { get: jest.fn().mockReturnValue('secret') } as never,
      modelWithQuery({
        findOne: jest
          .fn()
          .mockResolvedValue({ ...record, tenantId: 13, slug: 'main' }),
      }),
      modelWithQuery({ findOne: findTenant }),
      modelWithQuery({
        findOne: findEvent,
        insert: jest.fn().mockResolvedValue(record),
      }),
    );
    /**
     * Reuse the Stripe event ID when retrying the same checkout or invoice event.
     */
    async function deliver(
      type: Stripe.Event.Type,
      object: Partial<Stripe.Checkout.Session> | Partial<Stripe.Invoice>,
    ) {
      constructEvent.mockReturnValueOnce({
        id: `evt_${type}_${object.id}`,
        type,
        data: { object },
      });
      await service.handle('body', 'signature');
    }
    return {
      deliver,
      retrieve,
      syncFromStripeSubscription,
      findTenant,
      findEvent,
    };
  }

  /** Only usable checkout URLs count as created sessions. */
  it('skips failed checkout creation', async () => {
    const checkout = moduleRef.get(CreateStripeCheckoutSessionService);
    createSession.mockResolvedValueOnce({ ...session, url: null });
    await expect(checkout.execute(plan.slug)).rejects.toThrow(
      'Unable to create the Stripe checkout session.',
    );
    expect(trackEventForTenant).not.toHaveBeenCalled();
  });

  /** Relate checkout stages without forwarding raw session, customer or user data. */
  it('tracks creation and verified completion with distinct, repeatable capture IDs', async () => {
    const checkout = moduleRef.get(CreateStripeCheckoutSessionService);
    const { deliver, syncFromStripeSubscription, findEvent } =
      billingWebhooks();
    createSession.mockResolvedValueOnce(session);
    await expect(checkout.execute(plan.slug)).resolves.toEqual({
      url: session.url,
      sessionId: session.id,
    });
    // The dedicated subscription checkout event already records this action.
    expect(workflow).not.toHaveBeenCalled();
    const completed = { ...session, subscription: 'sub_1' };
    await deliver('checkout.session.completed', completed);
    await deliver('checkout.session.completed', completed);
    findEvent.mockResolvedValueOnce({ processedAt: new Date() });
    await deliver('checkout.session.completed', completed);

    expect(syncFromStripeSubscription).toHaveBeenCalledWith(42, {
      id: 'sub_1',
    });
    expect(syncFromStripeSubscription).toHaveBeenCalledTimes(2);
    const uuid = expect.stringMatching(/^[a-f0-9-]{36}$/);
    const properties = {
      subscriptionSlug: 'main',
      planSlug: plan.slug,
      checkoutKey: uuid,
    };
    const completion = {
      event: 'Subscription checkout completed',
      uuid,
      properties,
    };
    expect(trackEventForTenant.mock.calls).toEqual([
      [42, { event: 'Subscription checkout created', uuid, properties }],
      [42, completion],
      [42, completion],
    ]);
    const [[, created], [, first], [, repeat]] = trackEventForTenant.mock.calls;
    expect(first.properties.checkoutKey).toBe(created.properties.checkoutKey);
    expect(first.uuid).not.toBe(created.uuid);
    expect(repeat.uuid).toBe(first.uuid);
  });

  /** A failed sync must leave the webhook retryable without recording a premature completion. */
  it('reports checkout completion only after a successful sync', async () => {
    const { deliver, syncFromStripeSubscription } = billingWebhooks();
    const completed = { ...session, subscription: 'sub_1' };
    syncFromStripeSubscription.mockRejectedValueOnce(new Error('sync failed'));
    await expect(
      deliver('checkout.session.completed', completed),
    ).rejects.toThrow('sync failed');
    expect(trackEventForTenant).not.toHaveBeenCalled();

    await deliver('checkout.session.completed', completed);
    expect(trackEventForTenant).toHaveBeenCalledTimes(1);
    expect(trackEventForTenant).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ event: 'Subscription checkout completed' }),
    );
  });

  /** Expired sessions can lack a subscription and must never change billing state. */
  it('tracks expiration by workspace and session without syncing a subscription', async () => {
    const { deliver, retrieve, syncFromStripeSubscription, findTenant } =
      billingWebhooks();
    findTenant.mockResolvedValueOnce({ id: 42 });
    await deliver('checkout.session.expired', {
      ...session,
      subscription: null,
    });
    await deliver('checkout.session.expired', {
      ...session,
      id: 'cs_other',
      metadata: null,
    });
    expect(retrieve).not.toHaveBeenCalled();
    expect(syncFromStripeSubscription).not.toHaveBeenCalled();
    expect(findTenant).toHaveBeenCalledWith({
      stripeCustomerId: session.customer,
    });
    const uuid = expect.stringMatching(/^[a-f0-9-]{36}$/);
    const properties = { subscriptionSlug: 'main', checkoutKey: uuid };
    const expired = {
      event: 'Subscription checkout expired',
      uuid,
      properties,
    };
    expect(trackEventForTenant.mock.calls).toEqual([
      [42, { ...expired, properties: { ...properties, planSlug: plan.slug } }],
      [42, expired],
    ]);
    const [[, first], [, second]] = trackEventForTenant.mock.calls;
    expect(first.uuid).not.toBe(second.uuid);
    expect(first.properties.checkoutKey).not.toBe(
      second.properties.checkoutKey,
    );
  });

  /** Ignore unrelated checkouts and sessions that cannot be attributed to a workspace. */
  it('skips invoice checkouts and unowned expirations', async () => {
    const { deliver, retrieve } = billingWebhooks();
    await deliver('checkout.session.completed', {
      ...session,
      mode: 'payment',
    });
    await deliver('checkout.session.expired', { ...session, mode: 'payment' });
    await deliver('checkout.session.expired', { ...session, metadata: null });
    expect(trackEventForTenant).not.toHaveBeenCalled();
    expect(retrieve).not.toHaveBeenCalled();
  });

  /** Both successful webhook types can refer to a single invoice payment. */
  it('uses one PostHog ID per paid invoice without forwarding provider data', async () => {
    const { deliver } = billingWebhooks();
    /**
     * Deliver a distinct provider event for the selected invoice.
     */
    function deliverInvoice(type: Stripe.Event.Type, invoiceId: string) {
      return deliver(type, {
        id: invoiceId,
        subscription: 'sub_1',
        customer_email: 'private@example.com',
      });
    }

    await deliverInvoice('invoice.payment_failed', 'in_1');
    await deliverInvoice('invoice.paid', 'in_1');
    await deliverInvoice('invoice.payment_succeeded', 'in_1');
    await deliverInvoice('invoice.paid', 'in_2');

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
