import request = require('supertest');
import { DeploymentMode } from '@/utils/deployment';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

describe('Subscriptions (e2e)', () => {
  afterEach(jest.restoreAllMocks);

  it('/subscription (GET)', () => {
    return request(app.getHttpServer())
      .get('/subscription')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200)
      .expect((res) => {
        expect(Array.isArray(res.body.subscriptions)).toBe(true);
      });
  });

  /** Checks the Go prices offered to new subscribers for both billing periods. */
  it('/subscription/plans (GET) returns current Go prices', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/subscription/plans')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    const go = body.plans.find(
      /**
       * Selects the same family used by the Billing page.
       */
      (plan) => plan.slug === 'go',
    );
    expect(go.prices).toHaveLength(2);
    expect(go.prices).toContainEqual(
      expect.objectContaining({
        slug: 'go-monthly',
        interval: 'month',
        amount: 20,
        amount_formatted: '$20',
      }),
    );
    expect(go.prices).toContainEqual(
      expect.objectContaining({
        slug: 'go-annually',
        interval: 'year',
        amount: 180,
        amount_formatted: '$180',
      }),
    );
  });

  /** Tests the self-hosted guard even when the developer has Cloud billing configured. */
  it('/subscription/stripe/checkout_session (POST) is Cloud-only', () => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DEPLOYMENT_MODE: DeploymentMode.SelfHosted,
    });

    return request(app.getHttpServer())
      .post('/subscription/stripe/checkout_session')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ plan_slug: 'go-monthly' })
      .expect(400)
      .expect((res) => {
        expect(res.body.errors?.[0]?.type).toBe('BILLING_NOT_AVAILABLE');
      });
  });
});
