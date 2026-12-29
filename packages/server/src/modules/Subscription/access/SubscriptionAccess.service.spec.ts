import { SubscriptionAccessService } from './SubscriptionAccess.service';
import { ERRORS } from '../types';
import { SubscriptionFeature } from '../SubscriptionFeatures';
import { DeploymentMode } from '@/utils/deployment';

interface ServiceOptions {
  tenant?: Record<string, unknown> | null;
  subscription?: Record<string, unknown> | null;
}

/**
 * Builds the subscription access service with a tenant and a mock subscription lookup.
 */
function createService({
  tenant = { id: 1 },
  subscription = null,
}: ServiceOptions = {}) {
  const tenancyContext = {
    getTenant: jest.fn().mockResolvedValue(tenant),
  };
  const planSubscriptionQuery = {
    findOne: jest.fn().mockResolvedValue(subscription),
    withGraphFetched: jest.fn().mockReturnThis(),
  };
  const planSubscriptionModel = {
    query: jest.fn().mockReturnValue(planSubscriptionQuery),
  };

  const service = new SubscriptionAccessService(
    tenancyContext as never,
    planSubscriptionModel as never,
  );

  return { service, planSubscriptionQuery };
}

/**
 * Builds a provider-backed Go subscription with optional overrides.
 */
const buildSubscription = (overrides: Record<string, unknown> = {}) => ({
  /**
   * Defaults to a currently active subscription.
   */
  active: () => true,
  stripeSubscriptionId: 'sub_123',
  lemonSubscriptionId: null,
  plan: {
    slug: 'go-monthly',
    familySlug: 'go',
    price: 10,
  },
  ...overrides,
});

/**
 * Builds a subscription whose feature access follows a legacy plan family.
 */
const buildLegacySubscription = (
  familySlug: string,
  overrides: Record<string, unknown> = {},
) =>
  buildSubscription({
    plan: {
      slug: `${familySlug}-monthly`,
      familySlug,
      price: 10,
    },
    ...overrides,
  });

/** Exercises the Cloud allowance and existing paid access rules independently. */
describe('SubscriptionAccessService', () => {
  /** Exercise Cloud billing independently of the developer's deployment mode. */
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DEPLOYMENT_MODE: DeploymentMode.Cloud,
    });
  });
  afterEach(jest.restoreAllMocks);

  /** Separates free transaction usage from current and lapsed billing plans. */
  describe('requiresTransactionLimit', () => {
    /** Self-hosted installations never need a billing lookup. */
    it('skips self-hosted organizations', async () => {
      process.env.DEPLOYMENT_MODE = DeploymentMode.SelfHosted;
      const { service, planSubscriptionQuery } = createService();

      await expect(service.requiresTransactionLimit(3)).resolves.toBe(false);
      expect(planSubscriptionQuery.findOne).not.toHaveBeenCalled();
    });

    /** The allowance belongs to the specified organization and its main plan. */
    it('limits a Cloud organization without a subscription', async () => {
      const { service, planSubscriptionQuery } = createService();

      await expect(service.requiresTransactionLimit(3)).resolves.toBe(true);
      expect(planSubscriptionQuery.findOne).toHaveBeenCalledWith({
        tenantId: 3,
        slug: 'main',
      });
    });

    /** A local plan row cannot bypass the free limit. */
    it('limits a local Go subscription on Cloud', async () => {
      const { service } = createService({
        subscription: buildSubscription({ stripeSubscriptionId: null }),
      });

      await expect(service.requiresTransactionLimit(1)).resolves.toBe(true);
    });

    it.each([
      { stripeSubscriptionId: 'sub_123', lemonSubscriptionId: null },
      { stripeSubscriptionId: null, lemonSubscriptionId: 'legacy-1' },
    ])(
      'exempts paid plans and blocks lapsed plans before commit %o',
      /**
       * A lapsed paid plan stays read-only instead of restarting the allowance.
       */
      async (provider) => {
        for (const active of [true, false]) {
          const { service } = createService({
            subscription: buildSubscription({
              ...provider,
              active: jest.fn().mockReturnValue(active),
            }),
          });

          if (active) {
            await expect(service.requiresTransactionLimit(1)).resolves.toBe(
              false,
            );
          } else {
            await expect(
              service.requiresTransactionLimit(1),
            ).rejects.toMatchObject({
              response: { errors: [{ type: ERRORS.SUBSCRIPTION_INACTIVE }] },
            });
          }
        }
      },
    );
  });

  /** Covers ordinary writes outside the transaction counter. */
  describe('assertCanWrite', () => {
    /** Self-hosted installations do not participate in Cloud billing. */
    it('allows writes on self-hosted installations', async () => {
      process.env.DEPLOYMENT_MODE = DeploymentMode.SelfHosted;
      const { service } = createService();

      await expect(service.assertCanWrite()).resolves.toBeUndefined();
    });

    /** Requests without an organization have no subscription to check. */
    it('allows writes when no tenant is resolved', async () => {
      const { service } = createService({ tenant: null });

      await expect(service.assertCanWrite()).resolves.toBeUndefined();
    });

    /** Legacy local rows grant only the free allowance on Cloud. */
    it('allows free writes for a local Go record', async () => {
      const { service } = createService({
        subscription: buildSubscription({ stripeSubscriptionId: null }),
      });

      await expect(service.assertCanWrite()).resolves.toBeUndefined();
    });

    /** Active Stripe subscribers retain ordinary write access. */
    it('allows writes for an active provider-backed subscription', async () => {
      const { service } = createService({
        subscription: buildSubscription({
          stripeSubscriptionId: 'sub_123',
        }),
      });

      await expect(service.assertCanWrite()).resolves.toBeUndefined();
    });

    /** Preserves existing Lemon Squeezy subscriptions through their paid period. */
    it('allows writes for an active legacy provider subscription', async () => {
      const { service } = createService({
        subscription: buildSubscription({
          stripeSubscriptionId: null,
          lemonSubscriptionId: 'legacy-1',
        }),
      });
      await expect(service.assertCanWrite()).resolves.toBeUndefined();
    });

    /** New Cloud organizations can work without starting checkout. */
    it('allows writes when the Cloud organization has no subscription', async () => {
      const { service } = createService({ subscription: null });

      await expect(service.assertCanWrite()).resolves.toBeUndefined();
    });

    /** Cancellation cannot switch a former subscriber to free writes. */
    it('blocks writes for a canceled provider subscription', async () => {
      const { service } = createService({
        subscription: buildSubscription({
          active: jest.fn().mockReturnValue(false),
          stripeSubscriptionId: 'sub_123',
        }),
      });

      await expect(service.assertCanWrite()).rejects.toMatchObject({
        response: {
          errors: [{ type: ERRORS.SUBSCRIPTION_INACTIVE }],
        },
      });
    });
  });

  /** Verifies feature access for free, paid and inactive organizations. */
  describe('assertFeatureAccess', () => {
    /** Self-hosted feature access remains independent of billing. */
    it('allows self-hosted installations by default', async () => {
      process.env.DEPLOYMENT_MODE = DeploymentMode.SelfHosted;
      const { service } = createService();

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.SaleInvoices),
      ).resolves.toBeUndefined();
    });

    /** Tenant-agnostic requests skip plan checks. */
    it('allows contexts without a tenant', async () => {
      const { service } = createService({ tenant: null });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.SaleInvoices),
      ).resolves.toBeUndefined();
    });

    /** Go subscribers can use advanced features. */
    it('allows every feature for the Go plan', async () => {
      const { service } = createService({
        subscription: buildSubscription(),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Warehouses),
      ).resolves.toBeUndefined();
    });

    /** A plan label alone cannot grant paid access through a feature-specific route. */
    it('allows free reads and writes for local Go records on Cloud', async () => {
      const { service } = createService({
        subscription: buildSubscription({ stripeSubscriptionId: null }),
      });
      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Warehouses, {}, false),
      ).resolves.toBeUndefined();
      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Warehouses),
      ).resolves.toBeUndefined();
    });

    /** Free users receive the same feature checks as Go subscribers. */
    it('allows Go features on Cloud without a subscription', async () => {
      const { service } = createService();

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.ManualJournals),
      ).resolves.toBeUndefined();
      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Bills, {
          allowGoPlan: false,
        }),
      ).rejects.toMatchObject({
        response: { errors: [{ type: ERRORS.FEATURE_NOT_AVAILABLE }] },
      });
    });

    /** Basic subscribers retain their existing feature restrictions. */
    it('checks legacy plan feature sets', async () => {
      const { service } = createService({
        subscription: buildLegacySubscription('capital-basic'),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.SaleInvoices),
      ).resolves.toBeUndefined();

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Bills),
      ).rejects.toMatchObject({
        response: {
          errors: [{ type: ERRORS.FEATURE_NOT_AVAILABLE }],
        },
      });
    });

    /** Essential subscribers can continue working with bills. */
    it('grants the features included in the legacy essential plan', async () => {
      const { service } = createService({
        subscription: buildLegacySubscription('capital-essential'),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Bills),
      ).resolves.toBeUndefined();
    });

    /** Grandfathered plans keep access to features outside the catalog. */
    it('does not restrict unknown plan families', async () => {
      const { service } = createService({
        subscription: buildLegacySubscription('grandfathered-plan'),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Warehouses),
      ).resolves.toBeUndefined();
    });

    /** Lapsed subscribers can inspect previously posted transactions. */
    it('keeps reads available when the subscription is inactive', async () => {
      const { service } = createService({
        subscription: buildSubscription({
          active: jest.fn().mockReturnValue(false),
        }),
      });

      await expect(
        service.assertFeatureAccess(
          SubscriptionFeature.SaleInvoices,
          {},
          false,
        ),
      ).resolves.toBeUndefined();
    });

    /** Lapsed subscribers cannot write through feature-protected routes. */
    it('blocks writes when the subscription is inactive', async () => {
      const { service } = createService({
        subscription: buildSubscription({
          active: jest.fn().mockReturnValue(false),
        }),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.SaleInvoices, {}, true),
      ).rejects.toMatchObject({
        response: {
          errors: [{ type: ERRORS.SUBSCRIPTION_INACTIVE }],
        },
      });
    });

    /** An explicit exception can allow writes after a subscription lapses. */
    it('allows inactive access when explicitly requested', async () => {
      const { service } = createService({
        subscription: buildSubscription({
          active: jest.fn().mockReturnValue(false),
        }),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.SaleInvoices, {
          allowInactive: true,
        }),
      ).resolves.toBeUndefined();
    });

    /** Named plan exceptions remain independent of the feature catalog. */
    it('allows explicitly listed plans', async () => {
      const { service } = createService({
        subscription: buildLegacySubscription('capital-basic'),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Bills, {
          allowPlans: ['capital-basic-monthly'],
        }),
      ).resolves.toBeUndefined();
    });

    /** Routes can opt out of the Go feature grant. */
    it('rejects Go plan access when the Go bypass is disabled', async () => {
      const { service } = createService({
        subscription: buildSubscription(),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Warehouses, {
          allowGoPlan: false,
        }),
      ).rejects.toMatchObject({
        response: {
          errors: [{ type: ERRORS.FEATURE_NOT_AVAILABLE }],
        },
      });
    });

    /** Plan-specific errors preserve the feature and custom message. */
    it('uses the custom error type and message', async () => {
      const { service } = createService({
        subscription: buildLegacySubscription('capital-basic'),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Bills, {
          errorType: 'CUSTOM.FEATURE.ERROR',
          errorMessage: 'Upgrade to use bills.',
        }),
      ).rejects.toMatchObject({
        response: {
          message: 'Upgrade to use bills.',
          errors: [
            {
              type: 'CUSTOM.FEATURE.ERROR',
              payload: { feature: SubscriptionFeature.Bills },
            },
          ],
        },
      });
    });
  });
});
