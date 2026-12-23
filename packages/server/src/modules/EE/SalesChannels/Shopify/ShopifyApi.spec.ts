import {
  BadGatewayException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { SignJWT } from 'jose';
import { ShopifyApi, validShop } from './ShopifyApi';

const config = {
  SHOPIFY_CLIENT_ID: 'app-client',
  SHOPIFY_CLIENT_SECRET: 'local-shopify-secret-only-for-tests',
};
const api = new ShopifyApi(new ConfigService(config));
const shop = 'demo-store.myshopify.com';
const origin = 'https://' + shop;
const oauthUrl = origin + '/admin/oauth/access_token';
const shopId = 'gid://shopify/Shop/9007199254740993';
const session = { shop, accessToken: 'offline-token' };
const query = 'query Check { shop { id } }';
const identity = {
  shop: { id: shopId, myshopifyDomain: shop },
  currentAppInstallation: { accessScopes: [{ handle: 'read_orders' }] },
  orders: { nodes: [] },
};
const exchange = {
  client_id: config.SHOPIFY_CLIENT_ID,
  client_secret: config.SHOPIFY_CLIENT_SECRET,
  grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
  subject_token: 'id-token',
  subject_token_type: 'urn:ietf:params:oauth:token-type:id_token',
};
const grant = {
  access_token: session.accessToken,
  refresh_token: 'new-refresh-token',
  expires_in: 3600,
  refresh_token_expires_in: 7776000,
  scope: 'read_products, read_orders',
};
const now = 1798761600;

/** Signs a short-lived App Bridge ID token with selected claim overrides. */
function idToken(
  overrides: Record<string, unknown> = {},
  alg = 'HS256',
  secret = config.SHOPIFY_CLIENT_SECRET,
) {
  return new SignJWT({
    iss: origin + '/admin',
    dest: origin,
    sub: '123',
    aud: config.SHOPIFY_CLIENT_ID,
    nbf: now - 1,
    iat: now - 1,
    exp: now + 59,
    ...overrides,
  })
    .setProtectedHeader({ alg })
    .sign(Buffer.from(secret));
}

/** Stubs the HTTP boundary while exercising the complete response parsers. */
function transport(...bodies: unknown[]) {
  const post = jest
    .spyOn(axios, 'post')
    .mockRejectedValue(new Error('Unexpected request'));
  for (const data of bodies) post.mockResolvedValueOnce({ data });
  return post;
}

/** Fixes token lifetimes and lets each retry test advance its own clock. */
beforeEach(() => {
  jest.useFakeTimers({ now: now * 1000 });
});

/** Restores real time and the shared Axios client after every test. */
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** Keeps incomplete registrations and unsafe App Bridge identifiers out of the public page. */
it.each([
  { SHOPIFY_CLIENT_ID: 'bad"identifier', SHOPIFY_CLIENT_SECRET: 'secret' },
  { ...config, SHOPIFY_CLIENT_SECRET: '' },
])(
  'requires a configured app before accepting any session %#',
  async (settings) => {
    const unconfigured = new ShopifyApi(new ConfigService(settings));
    expect(unconfigured.isConfigured()).toBe(false);
    if (settings.SHOPIFY_CLIENT_SECRET)
      expect(unconfigured.clientId()).toBe('');
    await expect(unconfigured.authenticate('Bearer bad')).rejects.toThrow(
      ServiceUnavailableException,
    );
  },
);

/** Resolves the authenticated operator and store from the signed token alone. */
it('accepts a valid App Bridge session', async () => {
  const bearer = await idToken();
  expect(api.isConfigured()).toBe(true);
  await expect(api.authenticate('Bearer ' + bearer)).resolves.toEqual({
    bearer,
    shop,
    user: '123',
  });
});

/** Fails closed on invalid claims even when the signature is valid. */
it.each([
  { exp: now },
  { exp: undefined },
  { nbf: now + 1 },
  { nbf: undefined },
  { iat: now - 91 },
  { iat: undefined },
  { sub: undefined },
  { sub: '  ' },
  { sub: 123 },
  { aud: 'another-app' },
  { aud: [config.SHOPIFY_CLIENT_ID, 'another-app'] },
  { iss: 'https://other.myshopify.com/admin' },
  { iss: origin },
  { dest: 'http://' + shop },
  { dest: origin + '/' },
  { dest: 'https://other.myshopify.com' },
  {
    dest: 'https://invalid.example.com',
    iss: 'https://invalid.example.com/admin',
  },
])('rejects invalid App Bridge claims %#', async (claims) => {
  const bearer = await idToken(claims);
  await expect(api.authenticate('Bearer ' + bearer)).rejects.toThrow(
    UnauthorizedException,
  );
});

/** Accepts only compact HS256 ID tokens signed with the configured application secret. */
it('rejects invalid authorization headers, signatures and algorithms', async () => {
  const bearer = await idToken();
  for (const header of [
    '',
    'Basic ' + bearer,
    'Bearer ' + bearer + '=',
    'Bearer ' + bearer + '.',
    'Bearer ' + (await idToken({}, 'HS384')),
    'Bearer ' + (await idToken({}, 'HS256', 'different-secret')),
  ]) {
    await expect(api.authenticate(header)).rejects.toThrow(
      UnauthorizedException,
    );
  }
});

/** Blocks malformed or unrelated destinations before they receive OAuth or GraphQL credentials. */
it.each([
  '',
  'localhost',
  '127.0.0.1',
  'myshopify.com',
  'a.b.myshopify.com',
  '-a.myshopify.com',
  'a-.myshopify.com',
  'a'.repeat(64) + '.myshopify.com',
  'démо.myshopify.com',
  origin,
  shop + ':443',
  shop + '/admin',
  shop + '.',
  shop + '@example.org',
  shop + '.example.org',
  'example.org?x=' + shop,
])('refuses unsafe destinations %#', async (host) => {
  const post = transport();
  expect(validShop(host)).toBe(false);
  await expect(api.query({ ...session, shop: host }, query)).rejects.toThrow(
    UnauthorizedException,
  );
  await expect(api.refresh(host, 'refresh')).rejects.toThrow(
    UnauthorizedException,
  );
  expect(post).not.toHaveBeenCalled();
});

/** Confirms owner approval with an online token and a real order permission probe. */
it('extracts only the verified store ID from owner authorization', async () => {
  const post = transport(
    {
      access_token: 'online-token',
      associated_user: { account_owner: true, email: 'private@example.org' },
    },
    { data: identity },
  );
  await expect(api.owner(shop, 'id-token')).resolves.toBe(shopId);
  expect(post).toHaveBeenNthCalledWith(
    1,
    oauthUrl,
    {
      ...exchange,
      requested_token_type:
        'urn:shopify:params:oauth:token-type:online-access-token',
    },
    expect.objectContaining({ headers: {}, maxRedirects: 0 }),
  );
  expect(post).toHaveBeenNthCalledWith(
    2,
    origin + '/admin/api/2026-10/graphql.json',
    { query: expect.stringContaining('orders(first: 1)'), variables: {} },
    expect.objectContaining({
      headers: { 'X-Shopify-Access-Token': 'online-token' },
      maxRedirects: 0,
      maxContentLength: 8 * 1024 * 1024,
      timeout: 12000,
      signal: expect.anything(),
    }),
  );
});

/** Rejects staff sessions and ambiguous or missing ownership claims before probing. */
it.each([false, 'true', undefined])(
  'requires literal account_owner approval %#',
  async (account_owner) => {
    const post = transport({
      access_token: 'online-token',
      associated_user: { account_owner },
    });
    await expect(api.owner(shop, 'id-token')).rejects.toThrow(
      ForbiddenException,
    );
    expect(post).toHaveBeenCalledTimes(1);
  },
);

/** Requires the immutable Shopify ID, exact domain and exact order read grant together. */
it.each([
  { shop: { ...identity.shop, id: 'gid://shopify/Order/123' } },
  { shop: { ...identity.shop, myshopifyDomain: 'other.myshopify.com' } },
  {
    currentAppInstallation: { accessScopes: [{ handle: 'read_orders_other' }] },
  },
  { orders: null },
])(
  'rejects invalid identities and insufficient app permissions %#',
  async (change) => {
    transport({ data: { ...identity, ...change } });
    await expect(api.probe(session)).rejects.toThrow(ForbiddenException);
  },
);

/** Requests rotating access only for offline use and persists both replacement deadlines. */
it('exchanges and refreshes expiring offline grants', async () => {
  const post = transport(grant, {
    ...grant,
    access_token: 'rotated',
    refresh_token: 'replaced',
  });
  const expected = {
    accessToken: grant.access_token,
    refreshToken: grant.refresh_token,
    expiresAt: (now + grant.expires_in) * 1000,
    refreshExpiresAt: (now + grant.refresh_token_expires_in) * 1000,
  };
  await expect(api.authorize(shop, 'id-token')).resolves.toEqual(expected);
  expect(post).toHaveBeenNthCalledWith(
    1,
    oauthUrl,
    {
      ...exchange,
      requested_token_type:
        'urn:shopify:params:oauth:token-type:offline-access-token',
      expiring: '1',
    },
    expect.anything(),
  );
  await expect(api.refresh(shop, expected.refreshToken)).resolves.toEqual({
    ...expected,
    accessToken: 'rotated',
    refreshToken: 'replaced',
  });
  expect(post).toHaveBeenNthCalledWith(
    2,
    oauthUrl,
    {
      client_id: config.SHOPIFY_CLIENT_ID,
      client_secret: config.SHOPIFY_CLIENT_SECRET,
      grant_type: 'refresh_token',
      refresh_token: expected.refreshToken,
    },
    expect.anything(),
  );
});

/** Requires both tokens and positive lifetimes on every exchange. */
it.each([
  { access_token: '' },
  { refresh_token: undefined },
  { expires_in: 0 },
  { refresh_token_expires_in: -1 },
])('rejects incomplete or non-expiring grants %#', async (change) => {
  transport({ ...grant, ...change });
  await expect(api.authorize(shop, 'id-token')).rejects.toThrow(
    BadGatewayException,
  );
});

/** Disallows a refresh that no longer authorizes order reads. */
it('checks the exact returned scope on refresh', async () => {
  transport({ ...grant, scope: 'read_all_orders' });
  await expect(api.refresh(shop, 'refresh')).rejects.toThrow(
    ForbiddenException,
  );
});

/** Maps provider errors without retaining access tokens or customer details in the exception. */
it.each([
  { status: 400, oauth: true, expected: ForbiddenException },
  { status: 400, oauth: false, expected: BadGatewayException },
  { status: 401, oauth: false, expected: ForbiddenException },
  { status: 403, oauth: true, expected: ForbiddenException },
  { status: 500, oauth: false, expected: BadGatewayException },
  { status: undefined, oauth: false, expected: BadGatewayException },
])(
  'sanitizes HTTP failures without retrying %#',
  async ({ status, oauth, expected }) => {
    const post = transport().mockRejectedValueOnce({
      isAxiosError: true,
      config: { headers: { 'X-Shopify-Access-Token': session.accessToken } },
      response: status && { status, data: 'private@example.org' },
      message: 'private@example.org ' + config.SHOPIFY_CLIENT_SECRET,
    });
    const request = oauth
      ? api.authorize(shop, 'id-token')
      : api.query(session, query);
    await expect(request).rejects.toThrow(expected);
    await expect(request).rejects.not.toThrow(
      /private@example|offline-token|local-shopify-secret/,
    );
    await expect(request).rejects.not.toHaveProperty('config');
    expect(post).toHaveBeenCalledTimes(1);
  },
);

const throttled = { extensions: { code: 'THROTTLED' } };
const denied = {
  message: 'private@example.org',
  extensions: { code: 'ACCESS_DENIED' },
};

/** Simulates a throttled read reporting the store's available and restored cost points. */
function throttle(
  requestedQueryCost: number,
  currentlyAvailable: number,
  restoreRate: number,
  maximumAvailable = 2000,
) {
  return {
    errors: [throttled],
    extensions: {
      cost: {
        requestedQueryCost,
        throttleStatus: { currentlyAvailable, restoreRate, maximumAvailable },
      },
    },
  };
}

/** Rejects partial results and permanent errors immediately even when Shopify also reports throttling. */
it.each([
  { data: null },
  { data: [] },
  { data: identity, errors: [denied] },
  { data: identity, errors: [{ message: 'private@example.org' }] },
  { data: identity, errors: [throttled, denied] },
  throttle(1001, 0, 100),
  throttle(300, 0, 100, 200),
])('never retries unusable or permanently rejected reads %#', async (body) => {
  const post = transport(body);
  const result = api.query(session, query);
  await expect(result).rejects.toThrow(BadGatewayException);
  await expect(result).rejects.not.toThrow(/private@example/);
  expect(post).toHaveBeenCalledTimes(1);
});

/** Retries with identical input after restoring missing points and discards partial results. */
it.each([
  { body: throttle(155, 30, 100), wait: 1250 },
  { body: throttle(900, 0, 5), wait: 3000 },
  { body: throttle(5, 4, 100), wait: 250 },
  { body: throttle(50, 5, 0), wait: 1000 },
])(
  'applies the bounded query cost delay of $wait ms',
  async ({ body, wait }) => {
    const post = transport(
      { ...body, data: { shop: null } },
      { data: identity },
    );
    const result = api.query(session, '\n  ' + query, { id: shopId });
    await jest.advanceTimersByTimeAsync(wait - 1);
    expect(post).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual(identity);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1].slice(0, 2)).toEqual(
      post.mock.calls[0].slice(0, 2),
    );
  },
);

/** Falls back to two increasing waits when Shopify omits cost details and then stops. */
it('bounds repeated rate limiting without accepting an incomplete result', async () => {
  const body = { errors: [throttled] };
  const post = transport(body, body, body, { data: identity });
  const failure = expect(api.query(session, '{ shop { id } }')).rejects.toThrow(
    BadGatewayException,
  );
  await jest.advanceTimersByTimeAsync(999);
  expect(post).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(2000);
  expect(post).toHaveBeenCalledTimes(2);
  await jest.advanceTimersByTimeAsync(1);
  await failure;
  expect(post).toHaveBeenCalledTimes(3);
});

/** Keeps the retry loop specific to read queries and away from rotating token grants. */
it('never repeats mutations or token exchanges', async () => {
  const post = transport({ errors: [throttled] }, { errors: [throttled] });
  await expect(
    api.query(session, 'mutation Update { shopUpdate { shop { id } } }'),
  ).rejects.toThrow(BadGatewayException);
  await expect(api.refresh(shop, 'refresh')).rejects.toThrow(
    BadGatewayException,
  );
  expect(post).toHaveBeenCalledTimes(2);
});
