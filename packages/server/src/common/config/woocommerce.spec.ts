import wooCommerceConfig from './woocommerce';

afterEach(jest.restoreAllMocks);

/** Checks the registered factory with the same environment keys used by deployments. */
it('loads WooCommerce settings from the server environment', () => {
  jest.replaceProperty(process, 'env', {
    BASE_URL: 'https://books.example',
    WOOCOMMERCE_AUTH_CALLBACK_URL: 'https://api.example/callback',
    WOOCOMMERCE_WEBHOOK_URL: 'https://hooks.example/orders',
    SALES_CHANNELS_ENCRYPTION_KEY: 'test-key',
    WOOCOMMERCE_LOCAL_STORE_URLS: '  http://wordpress  ',
  });

  expect(wooCommerceConfig()).toMatchObject({
    baseUrl: 'https://books.example',
    authCallbackUrl: 'https://api.example/callback',
    webhookUrl: 'https://hooks.example/orders',
    encryptionKey: 'test-key',
    localStoreUrls: 'http://wordpress',
    selfHostedDevelopment: false,
  });
});

/** Keeps the scheduler and both workers disabled in every test process. */
it('enables WooCommerce workers only outside test runs', () => {
  expect(wooCommerceConfig({}).workersEnabled).toBe(true);
  expect(wooCommerceConfig({ NODE_ENV: 'test' }).workersEnabled).toBe(false);
  expect(wooCommerceConfig({ JEST_WORKER_ID: '1' }).workersEnabled).toBe(false);
});
