import cloudConfig, { DeploymentMode } from './cloud';
import { isCloudDeployment, isSelfHostedDeployment } from '@/utils/deployment';

/** Verifies that deployment mode is independent of Stripe credentials. */
describe('Cloud deployment configuration', () => {
  /** Isolates deployment settings from the developer's environment. */
  beforeEach(() => {
    jest.replaceProperty(process, 'env', { ...process.env });
    delete process.env.DEPLOYMENT_MODE;
    delete process.env.STRIPE_BILLING_SECRET_KEY;
    delete process.env.STRIPE_BILLING_WEBHOOK_SECRET;
  });

  afterEach(jest.restoreAllMocks);

  /** Covers the default even when a host has configured both billing keys. */
  it('defaults to self-hosted with Stripe billing credentials', () => {
    process.env.STRIPE_BILLING_SECRET_KEY = 'sk_test_123';
    process.env.STRIPE_BILLING_WEBHOOK_SECRET = 'whsec_123';

    expect(isCloudDeployment()).toBe(false);
    expect(isSelfHostedDeployment()).toBe(true);
    expect(cloudConfig()).toEqual({
      deploymentMode: DeploymentMode.SelfHosted,
      isCloud: false,
      isSelfHosted: true,
    });
  });

  /** Keeps empty and unrecognized values on the self-hosted path. */
  it.each(['SELF_HOSTED', '', 'unknown'])('runs %j as self-hosted', (mode) => {
    process.env.DEPLOYMENT_MODE = mode;

    expect(isCloudDeployment()).toBe(false);
    expect(isSelfHostedDeployment()).toBe(true);
    expect(cloudConfig()).toEqual({
      deploymentMode: DeploymentMode.SelfHosted,
      isCloud: false,
      isSelfHosted: true,
    });
  });

  /** Covers explicit Cloud setup before Stripe credentials are provisioned. */
  it.each(['CLOUD', ' cloud '])('runs %j as Cloud without Stripe', (mode) => {
    process.env.DEPLOYMENT_MODE = mode;

    expect(isCloudDeployment()).toBe(true);
    expect(isSelfHostedDeployment()).toBe(false);
    expect(cloudConfig()).toEqual({
      deploymentMode: DeploymentMode.Cloud,
      isCloud: true,
      isSelfHosted: false,
    });
  });
});
