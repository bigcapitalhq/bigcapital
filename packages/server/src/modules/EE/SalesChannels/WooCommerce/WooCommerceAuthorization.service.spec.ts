import type { RedisService } from '@liaoliaots/nestjs-redis';
import { ConfigService } from '@nestjs/config';
import { WooCommerceAuthorizationService } from './WooCommerceAuthorization.service';
import { WooCommerceCredentialsService } from './WooCommerceCredentials.service';

const store = {
  storeUrl: 'https://shop.example/wordpress',
  name: 'Test',
  version: 3,
};
const base = 'https://books.example';
const path = '/api/sales-channels/woocommerce/authorize/callback';

/**
 * Creates a deployment with a private configuration and captures only the initial Redis write.
 */
function deployment(overrides: Record<string, string> = {}) {
  const settings: Record<string, string> = {
    BASE_URL: base + '/',
    WOOCOMMERCE_AUTH_CALLBACK_URL: '',
    WOOCOMMERCE_WEBHOOK_URL: '',
    SALES_CHANNELS_ENCRYPTION_KEY: Buffer.alloc(32, 42).toString('base64'),
    NODE_ENV: 'production',
    DEPLOYMENT_MODE: 'SELF_HOSTED',
    ...overrides,
  };
  const config = new ConfigService();
  jest.spyOn(config, 'get').mockImplementation(
    /**
     * Keep environment variables in the current process out of this deployment.
     */
    (name: string) => settings[name],
  );
  const set = jest.fn().mockResolvedValue('OK');
  const redis = {
    getOrThrow: jest.fn().mockReturnValue({ set }),
  } as unknown as RedisService;
  const service = new WooCommerceAuthorizationService(
    config,
    redis,
    new WooCommerceCredentialsService(config),
  );
  return { service, set };
}

/** Verifies public subdirectories, the webhook management scope and a short-lived browser binding. */
it('builds the store grant and same-site default callback without exposing the verifier', async () => {
  const { service, set } = deployment();
  const { authorizationUrl, verifier, flowId } = await service.start(
    store,
    'owner',
  );
  const url = new URL(authorizationUrl);
  expect(url.origin + url.pathname).toBe(
    store.storeUrl + '/wc-auth/v1/authorize',
  );
  expect(Object.fromEntries(url.searchParams)).toEqual({
    app_name: 'Bigcapital',
    scope: 'read_write',
    user_id: flowId,
    callback_url: base + path,
    return_url: base + '/sales-channels?woocommerce=return',
  });
  expect(service.webhookUrl()).toBe(
    base + '/api/sales-channels/woocommerce/webhooks',
  );
  expect(authorizationUrl).not.toContain(verifier);
  expect(set).toHaveBeenCalledWith(
    expect.any(String),
    expect.any(String),
    'EX',
    600,
    'NX',
  );
  expect(JSON.stringify(set.mock.calls)).not.toContain(verifier);
  expect(JSON.stringify(set.mock.calls)).not.toContain(flowId);
});

/** Verifies that invalid destinations and missing encryption fail before any state is created. */
it('rejects unsafe deployment URLs before starting approval', async () => {
  for (const overrides of [
    { BASE_URL: '' },
    {
      BASE_URL: 'http://localhost:4001',
      WOOCOMMERCE_AUTH_CALLBACK_URL: base + path,
    },
    { BASE_URL: 'https://user:password@books.example' },
    { BASE_URL: base + '?query=yes' },
    { WOOCOMMERCE_AUTH_CALLBACK_URL: 'http://books.example' + path },
    { WOOCOMMERCE_AUTH_CALLBACK_URL: base + path + '#fragment' },
    { WOOCOMMERCE_AUTH_CALLBACK_URL: 'https://user@books.example' + path },
    { WOOCOMMERCE_WEBHOOK_URL: 'http://books.example/webhooks' },
    { WOOCOMMERCE_WEBHOOK_URL: 'https://books.example/webhooks?q=1' },
    { SALES_CHANNELS_ENCRYPTION_KEY: '' },
  ]) {
    const { service, set } = deployment(overrides);
    expect(service.available()).toBe(false);
    await expect(service.start(store, 'owner')).rejects.toThrow('Configure');
    expect(set).not.toHaveBeenCalled();
  }
});

/** Uses the private HTTPS relay without additional settings and keeps the verifier on the initiating origin. */
it('defaults local development to private approval and webhook routes', async () => {
  const { service, set } = deployment({
    NODE_ENV: 'development',
    BASE_URL: 'http://localhost:4000',
    SALES_CHANNELS_ENCRYPTION_KEY: '',
    APP_JWT_SECRET: 'app-secret-for-tests',
  });
  expect(service.available()).toBe(true);
  expect(service.webhookUrl()).toBe(
    'https://bc-woo-callback.test/api/sales-channels/woocommerce/webhooks',
  );
  await expect(service.start(store, 'owner')).rejects.toThrow('public HTTPS');
  expect(set).not.toHaveBeenCalled();
  for (const origin of [
    'http://127.0.0.1:4000',
    'http://localhost:4001',
    'http://localhost:4000.evil.test',
    'http://localhost@evil.test:4000',
    'https://evil.test',
    'null',
  ]) {
    const result = await service.start(
      { ...store, storeUrl: 'http://localhost:5050' },
      'owner',
      origin,
    );
    const url = new URL(result.authorizationUrl);
    expect(url.searchParams.get('callback_url')).toBe(
      'https://bc-woo-callback.test' + path,
    );
    const expected =
      origin === 'http://127.0.0.1:4000' ? origin : 'http://localhost:4000';
    expect(url.searchParams.get('return_url')).toBe(
      expected + '/sales-channels?woocommerce=return',
    );
  }
});

/** Mirrors a freshly copied .env.example and a Nest watcher with no explicit NODE_ENV. */
it('uses the local webapp for the stock server dev command only', () => {
  jest.replaceProperty(process, 'env', {
    ...process.env,
    npm_package_name: '@bigcapital/server',
    npm_lifecycle_event: 'dev',
  });
  try {
    const settings = { NODE_ENV: '', BASE_URL: 'http://example.com' };
    expect(deployment(settings).service.available()).toBe(true);
    for (const overrides of [
      { NODE_ENV: 'production' },
      { NODE_ENV: 'test' },
      { DEPLOYMENT_MODE: 'CLOUD' },
      { BASE_URL: 'http://localhost.evil.test:4000' },
      { WOOCOMMERCE_WEBHOOK_URL: 'http://localhost:3000' },
    ]) {
      expect(
        deployment({ ...settings, ...overrides }).service.available(),
      ).toBe(false);
    }
    process.env.npm_lifecycle_event = 'start';
    expect(deployment(settings).service.available()).toBe(false);
  } finally {
    jest.restoreAllMocks();
  }
});

/** Preserves a custom HTTPS relay for a self-hosted development instance on loopback. */
it('uses the plain WordPress route only for validated local stores', async () => {
  const local = { NODE_ENV: 'development', BASE_URL: 'http://localhost:4001' };
  const settings = { ...local, WOOCOMMERCE_AUTH_CALLBACK_URL: base + path };
  expect(
    deployment({ ...settings, DEPLOYMENT_MODE: 'CLOUD' }).service.available(),
  ).toBe(false);
  expect(
    deployment({
      ...settings,
      BASE_URL: 'http://remote.example',
    }).service.available(),
  ).toBe(false);
  const { service } = deployment(settings);
  const result = await service.start(
    { ...store, storeUrl: 'http://wordpress' },
    'owner',
  );
  const url = new URL(result.authorizationUrl);
  expect(url.pathname).toBe('/index.php');
  expect(url.searchParams.get('wc-auth-route')).toBe('authorize');
  expect(url.searchParams.get('wc-auth-version')).toBe('1');
  expect(url.searchParams.get('return_url')).toBe(
    local.BASE_URL + '/sales-channels?woocommerce=return',
  );
  expect(url.searchParams.get('callback_url')).toBe(base + path);
});

/** Allows an independent HTTPS delivery endpoint without putting it in the approval link. */
it('uses only the configured API for order notifications', async () => {
  const callback = 'https://api.example/tenant' + path;
  const deploymentWithPrefix = deployment({
    WOOCOMMERCE_AUTH_CALLBACK_URL: callback,
  });
  expect(deploymentWithPrefix.service.webhookUrl()).toBe(
    'https://api.example/tenant/api/sales-channels/woocommerce/webhooks',
  );
  const { service } = deployment({
    WOOCOMMERCE_AUTH_CALLBACK_URL: callback,
    WOOCOMMERCE_WEBHOOK_URL: 'https://hooks.example/orders/',
  });
  expect(service.webhookUrl()).toBe('https://hooks.example/orders');
  const grant = await service.start(store, 'owner');
  expect(grant.authorizationUrl).not.toContain('hooks.example');
});
