import { ConfigService } from '@nestjs/config';
import { GetStripeAuthorizationLinkService } from '../../StripePayment/GetStripeAuthorizationLink';
import { GetPaymentMethodsStateService } from './GetPaymentMethodsState';

const stripePayment = {
  secretKey: 'sk_test_private',
  publishableKey: 'pk_test_public',
  webhooksSecret: 'whsec_test_private',
};

/**
 * Reads the payment state for a tenant with no connected Stripe account.
 */
function getState(settings: Partial<typeof stripePayment>) {
  const config = new ConfigService({ stripePayment: settings });
  const paymentIntegration = jest.fn().mockReturnValue({
    query: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    findOne: jest.fn().mockResolvedValue(undefined),
  });
  const service = new GetPaymentMethodsStateService(
    new GetStripeAuthorizationLinkService(config),
    config,
    paymentIntegration,
  );
  return service.getPaymentMethodsState();
}

/** Checks the public Stripe configuration state returned to clients. */
describe('GetPaymentMethodsStateService', () => {
  /** Ensures only the publishable key is exposed when Stripe is configured. */
  it('reports true without exposing Stripe secrets', async () => {
    const state = await getState(stripePayment);

    expect(state.stripe.isStripeServerConfigured).toBe(true);
    expect(state.stripe.stripePublishableKey).toBe(
      stripePayment.publishableKey,
    );
    const response = JSON.stringify(state);
    expect(response).not.toContain(stripePayment.secretKey);
    expect(response).not.toContain(stripePayment.webhooksSecret);
  });

  /** Checks that missing and empty credentials always produce a boolean. */
  it.each(['secretKey', 'publishableKey', 'webhooksSecret'])(
    'reports false when %s is missing or empty',
    async (key) => {
      for (const value of [undefined, '']) {
        const state = await getState({ ...stripePayment, [key]: value });
        expect(state.stripe.isStripeServerConfigured).toBe(false);
      }
    },
  );
});
