import axios from 'axios';
import * as crypto from 'node:crypto';
import * as dns from 'node:dns';
import type { LookupFunction } from 'node:net';
import wooCommerceConfig from '@/common/config/woocommerce';
import { WooCommerceClient, WooCommerceScanLimit } from './WooCommerce.client';

const store = 'https://store.example/wordpress/';
const base = store + 'wp-json/wc/v3/';
const credentials = { consumerKey: 'ck_test', consumerSecret: 'cs_private' };
const deliveryUrl = 'https://app.example/api/webhooks/opaque-id';
const secret = 'private-webhook-signing-secret';
const subscription = {
  id: 12,
  topic: 'order.created' as const,
  delivery_url: deliveryUrl,
  status: 'active',
};
const from = new Date('2026-01-02T00:00:00Z');
const to = new Date('2026-01-03T00:00:00Z');
const client = new WooCommerceClient(wooCommerceConfig({}));

const product = {
  id: 23,
  type: 'simple',
  sku: 'SHIRT-Blue',
  name: 'Shirt - Blue',
  parent_id: 0,
  manage_stock: true,
  stock_quantity: 8,
};
const variation = { ...product, type: 'variation', parent_id: 17 };
const catalogProduct = {
  id: product.id,
  name: product.name,
  sku: product.sku,
  price: '32.25',
  description: '<p>Blue cotton shirt</p>',
  short_description: 'Cotton shirt',
  parent_id: 0,
};

const order = {
  id: 9,
  number: '009',
  status: 'processing',
  currency: 'USD',
  customer_id: 0,
  date_created_gmt: '2026-01-01T08:00:00',
  date_modified_gmt: '2026-01-02T00:00:00',
  date_paid_gmt: '2026-01-02T00:00:00',
  date_completed_gmt: null,
  payment_method: 'woocommerce_payments',
  payment_method_title: 'Card',
  transaction_id: 'pi_1',
  prices_include_tax: true,
  total: '110.00',
  total_tax: '10.00',
  discount_total: '10.00',
  shipping_total: '10.00',
  shipping_tax: '1.00',
  billing: { email: 'buyer@example.com' },
  line_items: [
    {
      id: 10,
      name: 'Item',
      product_id: 4,
      variation_id: 0,
      quantity: 1,
      subtotal: '100.00',
      subtotal_tax: '10.00',
      total: '90.00',
      total_tax: '9.00',
      taxes: [{ id: 7, total: '9.00', subtotal: '10.00' }],
      meta_data: [{ key: 'private', value: 'secret' }],
    },
  ],
  shipping_lines: [
    {
      id: 11,
      method_id: 'flat_rate',
      method_title: 'Shipping',
      total: '10.00',
      total_tax: '1.00',
      taxes: [{ id: 7, total: '1.00', subtotal: '' }],
    },
  ],
  tax_lines: [
    {
      id: 12,
      rate_id: 7,
      label: 'VAT',
      compound: false,
      tax_total: '9.00',
      shipping_tax_total: '1.00',
    },
  ],
  coupon_lines: [{ id: 13, code: 'SAVE', discount: '10.00' }],
  fee_lines: [],
  refunds: [{ id: 90, total: '-22.00' }],
};

const refund = {
  id: 90,
  parent_id: 9,
  date_created_gmt: '2026-01-02T12:00:00',
  amount: '22.00',
  refunded_payment: false,
  line_items: [],
};

/**
 * Simulates WooCommerce collection headers without disclosing credentials to a server.
 */
function page(data: unknown[], total = data.length, pageSize = 50) {
  return {
    data,
    headers: {
      'x-wp-total': String(total),
      'x-wp-totalpages': String(Math.ceil(total / pageSize)),
    },
  };
}

afterEach(
  /**
   * Restores network and resolver mocks.
   */
  () => jest.restoreAllMocks(),
);

/**
 * Isolates a self-hosted developer's local store list from the actual environment.
 */
function localClient(overrides: NodeJS.ProcessEnv = {}) {
  const config = wooCommerceConfig({
    NODE_ENV: 'development',
    DEPLOYMENT_MODE: 'SELF_HOSTED',
    BASE_URL: 'http://localhost:4000',
    npm_lifecycle_event: 'test',
    WOOCOMMERCE_LOCAL_STORE_URLS: 'http://wordpress, http://localhost:5050/',
    ...overrides,
  });
  return new WooCommerceClient(config);
}

/** Keeps HTTP disabled on cloud instances, in production and outside a recognized development run. */
it.each([
  { NODE_ENV: 'production' },
  { NODE_ENV: '' },
  { DEPLOYMENT_MODE: 'CLOUD' },
  { DEPLOYMENT_MODE: '' },
  { WOOCOMMERCE_LOCAL_STORE_URLS: '', BASE_URL: 'https://books.example' },
  { WOOCOMMERCE_LOCAL_STORE_URLS: '', BASE_URL: 'http://books.example' },
])('rejects HTTP before sending credentials with %j', async (overrides) => {
  const client = localClient(overrides);
  expect(client.suggestedStoreUrl).toBeUndefined();
  const get = jest.spyOn(axios, 'get');
  await expect(client.probe('http://wordpress', credentials)).rejects.toThrow(
    'public HTTPS',
  );
  expect(get).not.toHaveBeenCalled();
});

/** Accepts only the standard loopback WordPress origins without any WooCommerce environment settings. */
it('enables the local Docker store in the server dev script and honors narrower overrides', () => {
  const client = localClient({
    NODE_ENV: undefined,
    DEPLOYMENT_MODE: undefined,
    npm_package_name: '@bigcapital/server',
    npm_lifecycle_event: 'dev',
    WOOCOMMERCE_LOCAL_STORE_URLS: '',
  });
  expect(client.suggestedStoreUrl).toBe('http://localhost:5050');
  expect(client.canonicalStoreUrl('http://wordpress/')).toBe(
    'http://wordpress',
  );
  expect(client.canonicalStoreUrl('http://localhost:5050')).toBe(
    'http://localhost:5050',
  );
  for (const value of [
    'http://localhost:3000',
    'http://wordpress:8080',
    'http://127.0.0.1',
    'http://other',
  ]) {
    expect(
      /**
       * Reject other hostnames and ports before any network request.
       */
      () => client.canonicalStoreUrl(value),
    ).toThrow('public HTTPS');
  }
  const custom = localClient({ WOOCOMMERCE_LOCAL_STORE_URLS: 'http://other' });
  expect(custom.suggestedStoreUrl).toBe('http://other');
  expect(custom.canonicalStoreUrl('http://other')).toBe('http://other');
  expect(
    /**
     * A custom list replaces the defaults.
     */
    () => custom.canonicalStoreUrl('http://wordpress'),
  ).toThrow('public HTTPS');
});

/** Requires a listed hostname and port on every request, including single order reads. */
it('accepts only exact, local origins and blocks other destinations', async () => {
  const client = localClient({
    WOOCOMMERCE_LOCAL_STORE_URLS:
      'http://wordpress, http://localhost:5050/, http://127.0.0.1, http://2130706433, http://shop.example, http://localhost:99999, http://*',
  });
  const get = jest.spyOn(axios, 'get');
  expect(client.canonicalStoreUrl(' HTTP://WordPress/ ')).toBe(
    'http://wordpress',
  );
  expect(client.canonicalStoreUrl('http://localhost:5050')).toBe(
    'http://localhost:5050',
  );
  for (const site of [
    'http://localhost',
    'http://localhost:3001',
    'http://wordpress:5050',
    'http://wordpress/path',
    'http://wordpress?foo',
    'http://wordpress#section',
    'http://wordpress@other',
    'http://other@wordpress',
    'http://wordpress.test',
    'http://127.0.0.1',
    'http://2130706433',
    'http://shop.example',
    'http://*',
  ]) {
    await expect(client.order(site, credentials, '9')).rejects.toThrow(
      'public HTTPS',
    );
  }
  expect(get).not.toHaveBeenCalled();
});

/**
 * Fixes the nonce and timestamp for independent OAuth test vectors.
 */
function fixSignatureInputs() {
  jest.spyOn(Date, 'now').mockReturnValue(1700000000000);
  jest
    .spyOn(crypto as { randomBytes(size: number): Buffer }, 'randomBytes')
    .mockReturnValue(Buffer.from('0123456789abcdef0123456789abcdef', 'hex'));
}

/** Checks OAuth signatures against independent fixed vectors for the two connection probes. */
it('signs the logical store URL and uses only the loopback socket for HTTP', async () => {
  const client = localClient();
  fixSignatureInputs();
  const get = jest.spyOn(axios, 'get').mockResolvedValue(page([]));
  await client.probe('http://wordpress', credentials);
  const signatures = {
    orders: '10HK88hc0wVVE%2BRMMMn%2Br%2F%2Ft%2F38f7l6TVPDA77oSxGg%3D',
    refunds: 'I6KALm1g%2FWQyR2i0FZ5tzh%2FVBIUXyUmX5m3v3gEOcns%3D',
  };
  expect(get).toHaveBeenCalledTimes(2);
  for (const [resource, signature] of Object.entries(signatures)) {
    expect(get).toHaveBeenCalledWith(
      'http://127.0.0.1/index.php',
      expect.objectContaining({
        proxy: false,
        maxRedirects: 0,
        headers: expect.objectContaining({
          Host: 'wordpress',
          Authorization: expect.stringContaining(
            'oauth_signature="' + signature + '"',
          ),
        }),
        params: {
          dp: 8,
          per_page: 1,
          _fields: 'id',
          rest_route: '/wc/v3/' + resource,
        },
      }),
    );
  }
  for (const [, options] of get.mock.calls) {
    expect(options).not.toHaveProperty('auth');
    expect(JSON.stringify(options)).not.toContain(credentials.consumerSecret);
  }
});

/** Preserves the local port and issues a new signed header on each request. */
it('supports repeat reads with independent authorization on the configured port', async () => {
  const client = localClient();
  const get = jest
    .spyOn(axios, 'get')
    .mockResolvedValue({ data: order, headers: {} });
  for (let i = 0; i < 2; i++)
    await client.order('http://localhost:5050', credentials, '9');
  const [url, options] = get.mock.calls[0];
  expect(url).toBe('http://127.0.0.1:5050/index.php');
  expect(options.headers.Host).toBe('localhost:5050');
  expect(options.params.rest_route).toBe('/wc/v3/orders/9');
  expect(options.headers.Authorization).toMatch(/^OAuth /);
  expect(options.headers.Authorization).not.toBe(
    get.mock.calls[1][1].headers.Authorization,
  );
});

/** Exercises parsing before credentials can enter an outbound request. */
it('rejects untrusted URL forms and normalizes HTTPS subdirectories', () => {
  expect(
    client.canonicalStoreUrl(' https://STORE.example:443/wordpress/ '),
  ).toBe('https://store.example/wordpress');
  for (const value of [
    'http://store.example',
    'https://user:password@store.example',
    'https://store.example/#foo',
    'https://store.example/?a=1',
    'https://store.example:5000',
    'https://localhost',
    'https://127.0.0.1',
    'https://2130706433',
    'https://[::1]',
    'https://[::ffff:7f00:1]',
    'https://store.example\\other',
    'invalid',
  ]) {
    expect(
      /**
       * Checks that a rejected URL never reaches the network.
       */
      () => client.canonicalStoreUrl(value),
    ).toThrow('public HTTPS');
  }
});

/** Verifies the request contract and strips the trailing slash. */
it('probes both read endpoints with disabled redirects and proxies', async () => {
  const get = jest.spyOn(axios, 'get').mockResolvedValue(page([]));
  await client.probe(store, credentials);
  expect(get).toHaveBeenCalledTimes(2);
  for (const resource of ['orders', 'refunds']) {
    expect(get).toHaveBeenCalledWith(
      base + resource,
      expect.objectContaining({
        proxy: false,
        maxRedirects: 0,
        params: { dp: 8, per_page: 1, _fields: 'id' },
        auth: {
          username: credentials.consumerKey,
          password: credentials.consumerSecret,
        },
        signal: expect.any(AbortSignal),
        maxContentLength: 5242880,
      }),
    );
  }
});

/** Missing products can still be imported from their original order lines. */
it('batches unique catalog IDs and returns only available product details', async () => {
  const ids = Array.from(
    { length: 50 },
    /**
     * Fill one complete request before a repeated ID and one variation.
     */
    (_, index) => index + 1,
  );
  const variant = { ...catalogProduct, id: 51, parent_id: 17, price: '' };
  const get = jest
    .spyOn(axios, 'get')
    .mockResolvedValueOnce(page([{ ...catalogProduct, meta_data: [secret] }]))
    .mockResolvedValueOnce(page([variant]));

  const products = await client.productsById(store, credentials, [
    ...ids,
    catalogProduct.id,
    variant.id,
  ]);
  expect([...products.values()]).toEqual([catalogProduct, variant]);
  expect(products.get(variant.id)).toEqual(variant);
  expect(get).toHaveBeenCalledTimes(2);
  for (const [index, include] of [ids.join(','), '51'].entries()) {
    const [url, options] = get.mock.calls[index];
    expect(url).toBe(base + 'products');
    expect(options.headers.Authorization).toMatch(/^OAuth /);
    expect(options.params).toEqual({
      include,
      context: 'edit',
      per_page: 50,
      _fields: 'id,name,sku,price,description,short_description,parent_id',
    });
  }
});

/** Prevent invalid or repeated results from being associated with an order. */
it('rejects malformed, duplicate and unrequested catalog products', async () => {
  const get = jest.spyOn(axios, 'get');
  for (const result of [
    page([{ ...catalogProduct, id: 77 }]),
    page([catalogProduct, catalogProduct]),
    page([{ ...catalogProduct, price: 'unknown' }]),
    page([{ ...catalogProduct, parent_id: -1 }]),
    page([catalogProduct], 2),
  ]) {
    get.mockResolvedValueOnce(result);
    await expect(
      client.productsById(store, credentials, [catalogProduct.id, 24]),
    ).rejects.toThrow(/product|pagination/);
  }
});

/** An empty or unsafe ID list must never turn into an unrestricted catalog request. */
it('skips empty product reads and bounds catalog requests before sending', async () => {
  const get = jest.spyOn(axios, 'get');
  await expect(client.productsById(store, credentials, [])).resolves.toEqual(
    new Map(),
  );
  await expect(client.productsById(store, credentials, [0])).rejects.toThrow(
    'product ID',
  );
  const ids = Array.from(
    { length: 501 },
    /**
     * Supply one product more than a bounded order window permits.
     */
    (_, index) => index + 1,
  );
  await expect(client.productsById(store, credentials, ids)).rejects.toThrow(
    WooCommerceScanLimit,
  );
  expect(get).not.toHaveBeenCalled();
});

it.each([
  { site: store, item: product, route: 'products/23', quantity: 0 },
  {
    site: 'http://wordpress',
    item: variation,
    route: 'products/17/variations/23',
    quantity: 14,
  },
])(
  'publishes only the absolute quantity to $route on $site',
  /**
   * Confirms signed, bounded lookups and writes for both supported stock owners.
   */
  async ({ site, item, route, quantity }) => {
    const client = localClient();
    const get = jest.spyOn(axios, 'get').mockResolvedValue(page([item]));
    const put = jest.spyOn(axios, 'put').mockResolvedValue({
      data: { ...item, stock_quantity: quantity },
      headers: {},
    });
    await expect(
      client.syncStock(
        site,
        credentials,
        { sku: item.sku, name: 'Local name' },
        quantity,
      ),
    ).resolves.toBe('sku');
    expect(get).toHaveBeenCalledTimes(1);
    const local = 'http://127.0.0.1/index.php';
    const [lookup, read] = get.mock.calls[0];
    const [url, body, write] = put.mock.calls[0];
    expect(lookup).toBe(site === store ? base + 'products' : local);
    expect(read.params).toMatchObject({
      sku: item.sku,
      per_page: 2,
      context: 'edit',
      _fields: 'id,sku,manage_stock,stock_quantity,type,parent_id',
    });
    expect(url).toBe(site === store ? base + route : local);
    expect(body).toEqual({ stock_quantity: quantity });
    if (site !== store) {
      expect(read.params.rest_route).toBe('/wc/v3/products');
      expect(write.params.rest_route).toBe('/wc/v3/' + route);
    }
    for (const config of [read, write]) {
      expect(config).toMatchObject({ proxy: false, maxRedirects: 0 });
      expect(config).not.toHaveProperty('auth');
      expect(config.headers.Authorization).toMatch(/^OAuth /);
      expect(JSON.stringify(config)).not.toContain(credentials.consumerSecret);
    }
  },
);

/** Prevents fuzzy matches, duplicate results and parent-managed variations from becoming writes. */
it('skips missing, ambiguous, non-exact and shared stock without changing product settings', async () => {
  const get = jest.spyOn(axios, 'get');
  const put = jest.spyOn(axios, 'put').mockResolvedValue({});
  for (const items of [
    [product, variation],
    [{ ...product, sku: product.sku.toUpperCase() }],
    [{ ...product, manage_stock: false }],
    [{ ...variation, manage_stock: 'parent' }],
    [{ ...product, type: 'variable' }],
    [{ ...product, type: 'external' }],
    [{ ...variation, parent_id: 0 }],
    [{ ...variation, parent_id: variation.id }],
  ]) {
    get.mockClear().mockResolvedValue(page(items));
    await expect(
      client.syncStock(store, credentials, product, 7),
    ).resolves.toBe('unmatched');
    expect(get).toHaveBeenCalledTimes(1);
  }
  expect(put).not.toHaveBeenCalled();
});

/**
 * Simulates a full page of partial product-name matches preceding an exact result.
 */
function fuzzyProducts() {
  return Array.from(
    { length: 50 },
    /**
     * Preserve the requested ascending ID order while varying each partial title.
     */
    (_, index) => ({
      ...product,
      id: index + 1,
      name: product.name + ' ' + index,
    }),
  );
}

/** A missing local code permits a full-name match after every candidate has been checked. */
it('finds a case-insensitive full name on a later page and checks its SKU before writing', async () => {
  const item = { sku: ' ', name: '  SHIRT - blue ' };
  const get = jest
    .spyOn(axios, 'get')
    .mockResolvedValueOnce(page(fuzzyProducts(), 51))
    .mockResolvedValueOnce(
      page([{ ...product, id: 51, name: product.name + ' ' }], 51),
    );
  const put = jest.spyOn(axios, 'put').mockResolvedValue({
    data: { ...product, id: 51, stock_quantity: 4 },
    headers: {},
  });
  const canWrite = jest.fn().mockResolvedValue(true);
  await expect(
    client.syncStock(store, credentials, item, 4, canWrite),
  ).resolves.toBe('name');
  expect(get).toHaveBeenCalledTimes(2);
  for (const [index, [url, config]] of get.mock.calls.entries()) {
    expect(url).toBe(base + 'products');
    expect(config.params).toEqual({
      context: 'edit',
      search: 'SHIRT - blue',
      search_fields: 'name',
      page: index + 1,
      per_page: 50,
      orderby: 'id',
      order: 'asc',
      _fields: 'id,sku,manage_stock,stock_quantity,type,parent_id,name',
    });
  }
  expect(canWrite).toHaveBeenCalledWith({
    sku: product.sku,
    matchedBy: 'name',
  });
  expect(put).toHaveBeenCalledWith(
    base + 'products/51',
    { stock_quantity: 4 },
    expect.anything(),
  );
});

/** WooCommerce can expose an inherited SKU and shorter title only in the variation write response. */
it('falls back after zero SKU results and confirms an independently managed variation by ID', async () => {
  const get = jest
    .spyOn(axios, 'get')
    .mockResolvedValueOnce(page([]))
    .mockResolvedValueOnce(page([{ ...variation, sku: '' }]));
  const put = jest.spyOn(axios, 'put').mockResolvedValue({
    data: { ...variation, name: 'Blue', sku: 'PARENT', stock_quantity: 3 },
    headers: {},
  });
  await expect(client.syncStock(store, credentials, product, 3)).resolves.toBe(
    'name',
  );
  expect(get.mock.calls[0][1].params.sku).toBe(product.sku);
  expect(get.mock.calls[1][1].params.search).toBe(product.name);
  expect(put).toHaveBeenCalledWith(
    base + 'products/17/variations/23',
    { stock_quantity: 3 },
    expect.anything(),
  );
});

/** Prevents two local items from claiming the same product, even if both balances already agree. */
it('checks name matches for local collisions and stale preferences before accepting them', async () => {
  const item = { ...product, sku: '' };
  jest.spyOn(axios, 'get').mockResolvedValue(page([product]));
  const put = jest.spyOn(axios, 'put').mockResolvedValue({});
  const canWrite = jest
    .fn()
    .mockResolvedValueOnce('unmatched')
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  await expect(
    client.syncStock(store, credentials, item, 8, canWrite),
  ).resolves.toBe('unmatched');
  await expect(
    client.syncStock(store, credentials, item, 2, canWrite),
  ).resolves.toBe('stale');
  await expect(
    client.syncStock(store, credentials, item, 8, canWrite),
  ).resolves.toBe('name');
  expect(put).not.toHaveBeenCalled();
});

/** Rejects any ambiguous name regardless of the number of partial or ineligible matches. */
it('skips missing, fuzzy, conflicting, unsupported, duplicate and overly broad name matches', async () => {
  const get = jest.spyOn(axios, 'get').mockResolvedValue(page([]));
  const put = jest.spyOn(axios, 'put').mockResolvedValue({});
  const item = { ...product, sku: '' };
  for (const candidates of [
    [],
    [{ ...product, name: product.name + ' XL' }],
    [{ ...variation, manage_stock: 'parent' }],
    [{ ...product, type: 'variable' }],
    [
      product,
      {
        ...product,
        id: 24,
        name: product.name.toUpperCase(),
        manage_stock: false,
      },
    ],
  ]) {
    get.mockResolvedValueOnce(page(candidates));
    await expect(client.syncStock(store, credentials, item, 5)).resolves.toBe(
      'unmatched',
    );
  }
  get
    .mockResolvedValueOnce(page([]))
    .mockResolvedValueOnce(page([{ ...product, sku: 'OTHER' }]));
  await expect(client.syncStock(store, credentials, product, 5)).resolves.toBe(
    'unmatched',
  );
  const first = fuzzyProducts();
  first[0].name = product.name;
  get
    .mockResolvedValueOnce(page(first, 51))
    .mockResolvedValueOnce(page([{ ...product, id: 51 }], 51));
  await expect(client.syncStock(store, credentials, item, 5)).resolves.toBe(
    'unmatched',
  );
  get.mockResolvedValueOnce(page(first, 501));
  await expect(client.syncStock(store, credentials, item, 5)).resolves.toBe(
    'unmatched',
  );
  expect(put).not.toHaveBeenCalled();
});

/** Fail closed when WooCommerce cannot establish uniqueness over a stable set of results. */
it('does not fall back after SKU failures or publish from incomplete and unstable name pages', async () => {
  const get = jest
    .spyOn(axios, 'get')
    .mockRejectedValueOnce(new Error('offline'));
  const put = jest.spyOn(axios, 'put').mockResolvedValue({});
  await expect(
    client.syncStock(store, credentials, product, 3),
  ).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
  const first = fuzzyProducts();
  first[0].name = product.name;
  for (const second of [
    page([], 51),
    page([{ ...product, id: 50 }], 51),
    page([{ ...product, id: 51, name: null }], 51),
    page(
      [
        { ...product, id: 51 },
        { ...product, id: 52 },
      ],
      52,
    ),
  ]) {
    get.mockResolvedValueOnce(page(first, 51)).mockResolvedValueOnce(second);
    await expect(
      client.syncStock(store, credentials, { ...product, sku: '' }, 3),
    ).rejects.toThrow();
  }
  expect(put).not.toHaveBeenCalled();
});

/** Uses a nonempty WooCommerce SKU filter even for the literal SKU zero. */
it('accepts a matching stock balance without issuing a second write', async () => {
  const get = jest
    .spyOn(axios, 'get')
    .mockResolvedValue(page([{ ...product, sku: '0' }]));
  const put = jest.spyOn(axios, 'put').mockResolvedValue({});
  await expect(
    client.syncStock(store, credentials, { ...product, sku: '0' }, 8),
  ).resolves.toBe('sku');
  expect(get.mock.calls[0][1].params.sku).toBe('0,0');
  expect(put).not.toHaveBeenCalled();
});

/** Rechecks the local authorization only after a product needs a write. */
it('cancels a stock write if the source or connector changed during lookup', async () => {
  jest.spyOn(axios, 'get').mockResolvedValue(page([product]));
  const put = jest.spyOn(axios, 'put').mockResolvedValue({});
  const canWrite = jest.fn().mockResolvedValue(false);
  await expect(
    client.syncStock(store, credentials, product, 8, canWrite),
  ).resolves.toBe('sku');
  expect(canWrite).not.toHaveBeenCalled();
  await expect(
    client.syncStock(store, credentials, product, 1, canWrite),
  ).resolves.toBe('stale');
  expect(canWrite).toHaveBeenCalledWith({ sku: product.sku, matchedBy: 'sku' });
  expect(put).not.toHaveBeenCalled();
});

/** Verifies that only exact, well-formed product identifiers can form a write URL. */
it('rejects unsafe quantities, invalid IDs and incomplete lookups before writing stock', async () => {
  const get = jest.spyOn(axios, 'get');
  const put = jest.spyOn(axios, 'put').mockResolvedValue({});
  for (const quantity of [-1, 0.5, NaN, 2 ** 53])
    await expect(
      client.syncStock(store, credentials, product, quantity),
    ).rejects.toThrow('stock quantity');
  await expect(
    client.syncStock(store, credentials, { sku: ' ', name: ' ' }, 1),
  ).resolves.toBe('unmatched');
  expect(get).not.toHaveBeenCalled();
  for (const result of [
    page([{ ...product, id: 0 }]),
    page([{ ...variation, parent_id: 2 ** 53 }]),
    page([product], 2),
  ]) {
    get.mockResolvedValueOnce(result);
    await expect(
      client.syncStock(store, credentials, product, 1),
    ).rejects.toThrow();
  }
  expect(put).not.toHaveBeenCalled();
});

/** Keeps rejected or unconfirmed writes eligible for retry without leaking store secrets. */
it('requires confirmation of the requested SKU and quantity and sanitizes permission errors', async () => {
  jest.spyOn(axios, 'get').mockResolvedValue(page([product]));
  const put = jest.spyOn(axios, 'put');
  for (const changes of [
    { id: 25 },
    { sku: 'SHIRT-Red' },
    { manage_stock: false },
    { stock_quantity: 8 },
  ]) {
    put.mockResolvedValueOnce({
      data: { ...product, stock_quantity: 1, ...changes },
      headers: {},
    });
    await expect(
      client.syncStock(store, credentials, product, 1),
    ).rejects.toThrow('did not confirm');
  }
  put.mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 403, data: credentials.consumerSecret },
  });
  await expect(
    client.syncStock(store, credentials, product, 1),
  ).rejects.toThrow(
    'WooCommerce denied product access. Reconnect with an account that can read and update products.',
  );
});

/** Simulates a good answer followed by a mixed private response. */
it('validates every DNS answer in the TLS socket lookup on each request', async () => {
  const get = jest.spyOn(axios, 'get').mockResolvedValue(page([]));
  await client.probe(store, credentials);
  const lookup: LookupFunction = get.mock.calls[0][1].httpsAgent.options.lookup;
  const external = { address: '8.8.8.8', family: 4 };
  const ipv6 = { address: '2606:4700:4700::1111', family: 6 };
  const resolved = jest.fn();
  const dnsLookup = jest.spyOn(dns as { lookup: LookupFunction }, 'lookup');
  for (const address of [
    '',
    '127.0.0.1',
    '10.0.0.3',
    '100.64.0.1',
    '169.254.169.254',
    '168.63.129.16',
    '172.20.0.1',
    '192.168.1.1',
    '224.2.3.4',
    '::1',
    'fd00::1',
    '::ffff:192.168.0.1',
    'fe80::1',
    '64:ff9b::a00:1',
    '2002:a00:1::',
  ]) {
    const answer = [external, ipv6];
    if (address)
      answer.push({ address, family: address.includes(':') ? 6 : 4 });
    dnsLookup.mockImplementationOnce(
      /**
       * Returns the selected DNS records without using the network.
       */
      (_host, _options, callback) => callback(null, answer),
    );
    lookup('store.example', { all: true }, resolved);
    if (address)
      expect(resolved).toHaveBeenLastCalledWith(expect.any(Error), []);
    else expect(resolved).toHaveBeenLastCalledWith(null, answer);
  }
});

/** Confirms that paid older orders are retained with all mapping fields. */
it('fetches all modified order pages and drops PII, plugin fields and the exclusive upper bound', async () => {
  const first = [];
  for (let id = 1; id <= 50; id++) first.push({ ...order, id });
  const get = jest
    .spyOn(axios, 'get')
    .mockResolvedValueOnce(page(first, 52))
    .mockResolvedValueOnce(
      page(
        [
          { ...order, id: 51 },
          { ...order, id: 52, date_modified_gmt: to.toISOString() },
        ],
        52,
      ),
    );
  const orders = await client.orders(store, credentials, from, to);
  expect(orders).toHaveLength(51);
  expect(orders[50]).toMatchObject({
    id: 51,
    refunds: order.refunds,
    tax_lines: order.tax_lines,
  });
  expect(orders[0]).not.toHaveProperty('billing');
  expect(get.mock.calls[0][1].params._fields.split(',')).not.toContain(
    'billing',
  );
  expect(orders[0].line_items[0]).not.toHaveProperty('meta_data');
  expect(get.mock.calls[1][1].params).toMatchObject({
    dp: 8,
    page: 2,
    per_page: 50,
    dates_are_gmt: 'true',
    orderby: 'id',
    order: 'asc',
    modified_after: '2026-01-01T23:59:59.000Z',
    modified_before: '2026-01-03T00:00:01.000Z',
  });
});

/** Only opted-in stores request customer details on both scans and individual order reads. */
it('selects only supported billing and shipping fields for customer tracking', async () => {
  const buyer = {
    ...order,
    billing: { ...order.billing, first_name: 'Alex', plugin_key: 'secret' },
    shipping: { city: 'Tripoli', plugin_key: 'secret' },
  };
  const get = jest
    .spyOn(axios, 'get')
    .mockResolvedValueOnce(page([buyer]))
    .mockResolvedValueOnce({ data: buyer, headers: {} })
    .mockResolvedValueOnce({ data: buyer, headers: {} });
  const [scanned] = await client.orders(store, credentials, from, to, true);
  const single = await client.order(store, credentials, '9', true);
  for (const result of [scanned, single]) {
    expect(result.billing).toEqual({
      email: order.billing.email,
      first_name: 'Alex',
    });
    expect(result.shipping).toEqual({ city: 'Tripoli' });
  }
  for (const [, options] of get.mock.calls) {
    expect(options.params._fields.split(',')).toEqual(
      expect.arrayContaining(['billing', 'shipping']),
    );
  }
  expect(await client.order(store, credentials, '9')).not.toHaveProperty(
    'billing',
  );
});

/** Verifies the independent refunds endpoint. */
it('scans refunds by creation date without relying on the parent order status', async () => {
  const get = jest.spyOn(axios, 'get').mockResolvedValue(page([refund]));
  await expect(client.refunds(store, credentials, from, to)).resolves.toEqual([
    refund,
  ]);
  expect(get.mock.calls[0][0]).toEqual(base + 'refunds');
  expect(get.mock.calls[0][1].params).toMatchObject({
    dp: 8,
    after: '2026-01-01T23:59:59.000Z',
    before: '2026-01-03T00:00:01.000Z',
  });
});

/** Prevents a truncated or ambiguous batch from being presented as complete. */
it('fails closed on missing pagination, duplicate records, volume limits and malformed data', async () => {
  const get = jest.spyOn(axios, 'get');
  for (const response of [
    { data: [], headers: {} },
    page([], 2),
    page([order, order]),
    page([{}]),
    page(Array(50).fill(order), 501),
  ]) {
    get.mockResolvedValueOnce(response);
    await expect(client.orders(store, credentials, from, to)).rejects.toThrow();
  }
});

/**
 * Checks that old refund lookups include only the requested IDs and strip copied private metadata.
 */
async function readEarlierRefunds() {
  const original = { key: '_refunded_item_id', value: '10' };
  const item = {
    ...order.line_items[0],
    meta_data: [...order.line_items[0].meta_data, original],
  };
  const first = { ...refund, line_items: [item] };
  const second = { ...refund, id: 91 };
  const get = jest
    .spyOn(axios, 'get')
    .mockResolvedValueOnce(page([first, second]))
    .mockResolvedValueOnce(page([first]))
    .mockResolvedValueOnce(page([first, first]))
    .mockResolvedValueOnce(page([first, { ...second, id: 92 }]));
  const ids = [90, 91];
  const result = await client.refundsById(store, credentials, ids);
  expect(get.mock.calls[0][0]).toBe(base + 'refunds');
  expect(get.mock.calls[0][1].params).toMatchObject({
    include: '90,91',
    dp: 8,
    per_page: 50,
  });
  expect(result[0].line_items[0].meta_data).toEqual([original]);
  for (let i = 0; i < 3; i++)
    await expect(client.refundsById(store, credentials, ids)).rejects.toThrow(
      /refund/,
    );
}
it('loads complete older refund details in batches', readEarlierRefunds);

/** Protects the approval step from path manipulation and unexpected response IDs. */
it('accepts only the requested order on a fresh read', async () => {
  const get = jest
    .spyOn(axios, 'get')
    .mockResolvedValue({ data: order, headers: {} });
  await expect(client.order(store, credentials, '../')).rejects.toThrow(
    'order ID',
  );
  expect(get).not.toHaveBeenCalled();
  await expect(client.order(store, credentials, '10')).rejects.toThrow(
    'different order',
  );
  await expect(client.order(store, credentials, '9')).resolves.toMatchObject({
    id: 9,
  });
  expect(get.mock.calls[1][0]).toBe(base + 'orders/9');
  expect(get.mock.calls[1][1].params.dp).toBe(8);
});

/** Simulates an upstream error with secrets in the message and body. */
it('sanitizes remote errors before returning them to callers', async () => {
  jest.spyOn(axios, 'get').mockRejectedValue({
    isAxiosError: true,
    message: credentials.consumerSecret,
    response: { status: 401, data: credentials },
  });
  await expect(client.probe(store, credentials)).rejects.toThrow(
    'WooCommerce denied access. Reconnect with an account that can read orders and refunds.',
  );
});

/** Verifies each method, including the plain-permalink route and force flag, against fixed signatures. */
it.each([
  {
    site: store,
    postSignature: 'c3yB2pyIb13ayqS6YI8UfbXlKaqibOhONhMYz1rXaoI%3D',
    deleteSignature: '0kvMXgNgoPemxOBrqgVspYIyhaT8mFw2V76%2Be3c5ZOM%3D',
  },
  {
    site: 'http://wordpress',
    postSignature: 'AoXW%2BztR7NfL8G4D8Q02ujNQmfQm24ZQZGHVm7hG3Og%3D',
    deleteSignature: 'oZovELF9HnbVKITc8Fv10kExtVlms94FMV5627jxh1s%3D',
  },
])(
  'signs order webhook creation and removal for $site',
  /**
   * Checks both request paths without contacting WooCommerce.
   */
  async ({ site, postSignature, deleteSignature }) => {
    const client = localClient();
    fixSignatureInputs();
    const keys = { ...credentials, signed: true as const };
    const response = { data: subscription, headers: {} };
    const post = jest.spyOn(axios, 'post').mockResolvedValue(response);
    const get = jest.spyOn(axios, 'get').mockResolvedValue(response);
    const remove = jest.spyOn(axios, 'delete').mockResolvedValue(response);

    await expect(
      client.createWebhook(site, keys, 'order.created', deliveryUrl, secret),
    ).resolves.toBe(12);
    await client.deleteWebhook(site, keys, 12, deliveryUrl);

    const local = 'http://127.0.0.1/index.php';
    const target = site === store ? base + 'webhooks/12' : local;
    const [url, body, create] = post.mock.calls[0];
    expect(url).toBe(site === store ? base + 'webhooks' : local);
    expect(body).toEqual({
      name: expect.stringContaining('Bigcapital'),
      topic: 'order.created',
      status: 'active',
      delivery_url: deliveryUrl,
      secret,
    });
    expect(create.headers.Authorization).toContain(
      'oauth_signature="' + postSignature + '"',
    );
    expect(get.mock.calls[0][0]).toBe(target);
    expect(remove.mock.calls[0][0]).toBe(target);
    const deletion = remove.mock.calls[0][1];
    expect(deletion.params.force).toBe('true');
    expect(deletion.headers.Authorization).toContain(
      'oauth_signature="' + deleteSignature + '"',
    );
    for (const config of [create, get.mock.calls[0][1], deletion]) {
      expect(config).toMatchObject({ proxy: false, maxRedirects: 0 });
      expect(config).not.toHaveProperty('auth');
      expect(config.params).not.toHaveProperty('dp');
      expect(config.headers.Authorization).toMatch(/^OAuth /);
      expect(JSON.stringify(config)).not.toContain(credentials.consumerSecret);
      expect(JSON.stringify(config)).not.toContain(secret);
      if (site === store)
        expect(config.httpsAgent.options.lookup).toEqual(expect.any(Function));
      else expect(config.headers.Host).toBe('wordpress');
    }
  },
);

/** Rejects incorrect subscription details and keeps permissions errors free of secrets. */
it('requires an active webhook for the requested topic and destination', async () => {
  const post = jest.spyOn(axios, 'post');
  const response = { data: subscription, headers: {} };
  jest.spyOn(axios, 'get').mockResolvedValue(response);
  const remove = jest.spyOn(axios, 'delete').mockResolvedValue(response);
  for (const changes of [
    { id: 0 },
    { status: 'disabled' },
    { topic: 'order.updated' },
    { delivery_url: 'https://other.example' },
  ]) {
    post.mockResolvedValueOnce({
      data: { ...subscription, ...changes },
      headers: {},
    });
    await expect(
      client.createWebhook(
        store,
        credentials,
        'order.created',
        deliveryUrl,
        secret,
      ),
    ).rejects.toThrow('did not confirm');
  }
  expect(remove).toHaveBeenCalledTimes(2);
  post.mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 403, data: secret },
  });
  await expect(
    client.createWebhook(
      store,
      credentials,
      'order.updated',
      deliveryUrl,
      secret,
    ),
  ).rejects.toThrow(
    'WooCommerce denied webhook access. Approve Read/Write access with an account that can manage webhooks.',
  );
});

/** Avoids deleting another connection's webhook, including when the saved ID has been reused. */
it('checks the webhook ID and delivery URL and tolerates a previously removed webhook', async () => {
  const missing = {
    isAxiosError: true,
    response: {
      status: 404,
      data: { code: 'woocommerce_rest_shop_webhook_invalid_id' },
    },
  };
  const get = jest.spyOn(axios, 'get');
  const remove = jest.spyOn(axios, 'delete').mockRejectedValue(missing);
  await expect(
    client.deleteWebhook(store, credentials, -1, deliveryUrl),
  ).rejects.toThrow('webhook ID');
  expect(get).not.toHaveBeenCalled();
  for (const changes of [
    { id: 42 },
    { delivery_url: deliveryUrl + '-other' },
  ]) {
    get.mockResolvedValueOnce({
      data: { ...subscription, ...changes },
      headers: {},
    });
    await expect(
      client.deleteWebhook(store, credentials, 12, deliveryUrl),
    ).rejects.toThrow('verify ownership');
  }
  get.mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 404, data: { code: 'rest_no_route' } },
  });
  await expect(
    client.deleteWebhook(store, credentials, 12, deliveryUrl),
  ).rejects.toThrow('configure webhooks');
  get.mockRejectedValueOnce(missing);
  await client.deleteWebhook(store, credentials, 12, deliveryUrl);
  expect(remove).not.toHaveBeenCalled();
  get.mockResolvedValueOnce({ data: subscription, headers: {} });
  await client.deleteWebhook(store, credentials, 12, deliveryUrl);
  expect(remove).toHaveBeenCalledTimes(1);
});

/** Keeps callback-issued secrets off the wire even when the configured destination uses TLS. */
it('signs native HTTPS reads without falling back to Basic authentication', async () => {
  const get = jest.spyOn(axios, 'get').mockResolvedValue(page([]));
  await client.probe(store, { ...credentials, signed: true });
  expect(get).toHaveBeenCalledTimes(2);
  for (const [url, options] of get.mock.calls) {
    expect(url).toMatch(
      /^https:\/\/store\.example\/wordpress\/wp-json\/wc\/v3\/(orders|refunds)$/,
    );
    expect(options).not.toHaveProperty('auth');
    expect(options.headers.Authorization).toMatch(/^OAuth /);
    expect(options.headers.Authorization).toContain(
      'oauth_signature_method="HMAC-SHA256"',
    );
    expect(JSON.stringify(options)).not.toContain(credentials.consumerSecret);
    expect(options.maxRedirects).toBe(0);
  }
});
