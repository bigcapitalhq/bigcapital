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

/** Creates a deployment with a private configuration and captures only the initial Redis write. */
function deployment(overrides: Record<string, string> = {}) {
  const settings: Record<string, string> = {
    BASE_URL: base + '/',
    WOOCOMMERCE_AUTH_CALLBACK_URL: '',
    SALES_CHANNELS_ENCRYPTION_KEY: Buffer.alloc(32, 42).toString('base64'),
    NODE_ENV: 'production',
    DEPLOYMENT_MODE: 'SELF_HOSTED',
    ...overrides,
  };
  const config = new ConfigService();
  jest.spyOn(config, 'get').mockImplementation(
    /** Keep environment variables in the current process out of this deployment. */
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

/** Verifies public subdirectories, the read-only scope and a short-lived browser binding. */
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
    scope: 'read',
    user_id: flowId,
    callback_url: base + path,
    return_url: base + '/sales-channels?woocommerce=return',
  });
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
it('leaves manual connection independent of native authorization availability', async () => {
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
    { SALES_CHANNELS_ENCRYPTION_KEY: '' },
  ]) {
    const { service, set } = deployment(overrides);
    expect(service.available()).toBe(false);
    await expect(service.start(store, 'owner')).rejects.toThrow('Configure');
    expect(set).not.toHaveBeenCalled();
  }
});

/** Requires an HTTPS relay even for a self-hosted development instance on loopback. */
it('uses the plain WordPress route only for validated local stores', async () => {
  const local = { NODE_ENV: 'development', BASE_URL: 'http://localhost:4001' };
  expect(deployment(local).service.available()).toBe(false);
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
