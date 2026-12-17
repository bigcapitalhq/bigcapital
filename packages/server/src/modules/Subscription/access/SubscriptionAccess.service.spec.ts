import { SubscriptionAccessService } from './SubscriptionAccess.service';
import { ERRORS } from '../types';
import { SubscriptionFeature } from '../SubscriptionFeatures';
import { DeploymentMode } from '@/utils/deployment';

interface ServiceOptions {
  tenant?: Record<string, unknown> | null;
  subscription?: Record<string, unknown> | null;
}

/** Builds the subscription access service with a tenant and a mock subscription lookup. */
function createService({
  tenant = { id: 1 },
  subscription = null,
}: ServiceOptions = {}) {
  const tenancyContext = {
    getTenant: jest.fn().mockResolvedValue(tenant),
  };
  const planSubscriptionQuery = {
    findOne: jest.fn().mockReturnThis(),
    withGraphFetched: jest.fn().mockResolvedValue(subscription),
  };
  const planSubscriptionModel = {
    query: jest.fn(() => planSubscriptionQuery),
  };

  const service = new SubscriptionAccessService(
    tenancyContext as never,
    planSubscriptionModel as never,
  );

  return { service };
}

const buildSubscription = (overrides: Record<string, unknown> = {}) => ({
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

describe('SubscriptionAccessService', () => {
  /** Exercise Cloud billing independently of the developer's deployment mode. */
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DEPLOYMENT_MODE: DeploymentMode.Cloud,
    });
  });
  afterEach(jest.restoreAllMocks);

  describe('assertCanWrite', () => {
    it('allows writes on self-hosted installations', async () => {
      process.env.DEPLOYMENT_MODE = DeploymentMode.SelfHosted;
      const { service } = createService();

      await expect(service.assertCanWrite()).resolves.toBeUndefined();
    });

    it('allows writes when no tenant is resolved', async () => {
      const { service } = createService({ tenant: null });

      await expect(service.assertCanWrite()).resolves.toBeUndefined();
    });

    /** Legacy local rows must never grant paid Cloud access. */
    it('blocks writes for a local Go record even with an open period', async () => {
      const { service } = createService({
        subscription: buildSubscription({ stripeSubscriptionId: null }),
      });

      await expect(service.assertCanWrite()).rejects.toMatchObject({
        response: { errors: [{ type: ERRORS.SUBSCRIPTION_INACTIVE }] },
      });
    });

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

    it('blocks writes when the Cloud organization has no subscription', async () => {
      const { service } = createService({ subscription: null });

      await expect(service.assertCanWrite()).rejects.toMatchObject({
        response: {
          errors: [{ type: ERRORS.SUBSCRIPTION_INACTIVE }],
        },
      });
    });

    it('blocks writes for a canceled provider subscription', async () => {
      const { service } = createService({
        subscription: buildSubscription({
          active: () => false,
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

  describe('assertFeatureAccess', () => {
    it('allows self-hosted installations by default', async () => {
      process.env.DEPLOYMENT_MODE = DeploymentMode.SelfHosted;
      const { service } = createService();

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.SaleInvoices),
      ).resolves.toBeUndefined();
    });

    it('allows contexts without a tenant', async () => {
      const { service } = createService({ tenant: null });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.SaleInvoices),
      ).resolves.toBeUndefined();
    });

    it('allows every feature for the Go plan', async () => {
      const { service } = createService({
        subscription: buildSubscription(),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Warehouses),
      ).resolves.toBeUndefined();
    });

    /** A plan label alone cannot grant access through a feature-specific route. */
    it('keeps local Go records read-only on Cloud', async () => {
      const { service } = createService({
        subscription: buildSubscription({ stripeSubscriptionId: null }),
      });
      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Warehouses, {}, false),
      ).resolves.toBeUndefined();
      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Warehouses),
      ).rejects.toMatchObject({
        response: { errors: [{ type: ERRORS.SUBSCRIPTION_INACTIVE }] },
      });
    });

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

    it('grants the features included in the legacy essential plan', async () => {
      const { service } = createService({
        subscription: buildLegacySubscription('capital-essential'),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Bills),
      ).resolves.toBeUndefined();
    });

    it('does not restrict unknown plan families', async () => {
      const { service } = createService({
        subscription: buildLegacySubscription('grandfathered-plan'),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.Warehouses),
      ).resolves.toBeUndefined();
    });

    it('keeps reads available when the subscription is inactive', async () => {
      const { service } = createService({
        subscription: buildSubscription({
          active: () => false,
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

    it('blocks writes when the subscription is inactive', async () => {
      const { service } = createService({
        subscription: buildSubscription({
          active: () => false,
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

    it('allows inactive access when explicitly requested', async () => {
      const { service } = createService({
        subscription: buildSubscription({
          active: () => false,
        }),
      });

      await expect(
        service.assertFeatureAccess(SubscriptionFeature.SaleInvoices, {
          allowInactive: true,
        }),
      ).resolves.toBeUndefined();
    });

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
