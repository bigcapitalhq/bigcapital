import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { SubscriptionAccessService } from '@/modules/Subscription/access/SubscriptionAccess.service';
import { SubscriptionAccessGuard } from '@/modules/Subscription/guards/SubscriptionAccess.guard';
import { PlanSubscription } from '@/modules/Subscription/models/PlanSubscription';
import { DeploymentMode } from '@/utils/deployment';
import { BankingPlaidController } from './BankingPlaid.controller';

/**
 * Exercises the actual controller metadata and access guard without contacting Plaid.
 */
function checkConnection(
  method: keyof BankingPlaidController,
  subscription?: PlanSubscription,
) {
  const query = {
    withGraphFetched: jest.fn().mockReturnThis(),
    findOne: jest.fn().mockResolvedValue(subscription),
  };
  const access = new SubscriptionAccessService(
    { getTenant: jest.fn().mockResolvedValue({ id: 1 }) } as never,
    { query: jest.fn().mockReturnValue(query) } as never,
  );
  const context = new ExecutionContextHost(
    [{ method: 'POST' }],
    BankingPlaidController,
    BankingPlaidController.prototype[method],
  );
  return new SubscriptionAccessGuard(new Reflector(), access).canActivate(
    context,
  );
}

/** Protects both steps even when a caller already holds a public token. */
describe('Plaid bank connections', () => {
  /** Use Cloud rules independently of the developer's environment. */
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DEPLOYMENT_MODE: DeploymentMode.Cloud,
    });
  });
  afterEach(jest.restoreAllMocks);

  it.each(['getLinkToken', 'exchangeToken'] as const)(
    'requires a paid subscription for %s on Cloud',
    /**
     * Neither a local Go record nor an expired plan can unlock Plaid Link.
     */
    async (method) => {
      const local = PlanSubscription.fromJson({ slug: 'main', endsAt: null });
      const canceled = PlanSubscription.fromJson({
        slug: 'main',
        stripeSubscriptionId: 'sub_1',
        stripeStatus: 'canceled',
      });
      for (const subscription of [undefined, local, canceled]) {
        await expect(
          checkConnection(method, subscription),
        ).rejects.toMatchObject({
          response: {
            errors: [{ type: 'ORGANIZATION.SUBSCRIPTION.PAID_REQUIRED' }],
          },
        });
      }
    },
  );

  it.each(['getLinkToken', 'exchangeToken'] as const)(
    'keeps %s available to subscribers and self-hosted installations',
    /**
     * Both deployments retain their existing access to Plaid.
     */
    async (method) => {
      const paid = PlanSubscription.fromJson({
        slug: 'main',
        stripeSubscriptionId: 'sub_1',
        stripeStatus: 'active',
      });
      await expect(checkConnection(method, paid)).resolves.toBe(true);
      process.env.DEPLOYMENT_MODE = DeploymentMode.SelfHosted;
      await expect(checkConnection(method)).resolves.toBe(true);
    },
  );
});
