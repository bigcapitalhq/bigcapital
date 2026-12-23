import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { BadGatewayException } from '@nestjs/common';
import { createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import request = require('supertest');
import { snakeToCamel } from '@/common/interceptors/serialize.interceptor';
import type { SalesChannelDto } from '@/modules/SalesChannels/SalesChannel.dto';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { ShopifyInstallation } from '@/modules/EE/SalesChannels/Shopify/ShopifyInstallation';
import { ShopifyApi } from '@/modules/EE/SalesChannels/Shopify/ShopifyApi';
import {
  shopifyOrderFixture,
  shopifyMoney,
} from '@/modules/EE/SalesChannels/Shopify/ShopifyOrders.fixture';
import { ShopifyPairingService } from '@/modules/EE/SalesChannels/Shopify/ShopifyPairing.service';
import { app, authenticatedUserId, orgainzationId } from './init-app-test';
import {
  authHeaders,
  createCustomer,
  createTaxRate,
  fetchLegs,
  sumCredits,
  sumDebits,
} from './_utils/gl';
import { createBankAccount, getTenantDb, post } from './_utils/reconciliation';

/** Exercise the licensed connector workflow while retaining the real permissions and feature guards. */
beforeEach(function enableConnectorLicense() {
  jest
    .spyOn(app.get(EnterpriseLicenseService), 'hasAccess')
    .mockReturnValue(true);
});

const route = '/sales-channels/shopify';
const shop = 'sales-channel-e2e.myshopify.com';
const origin = 'https://' + shop;
const config = {
  SALES_CHANNELS_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  SHOPIFY_CLIENT_ID: 'shopify-e2e',
  SHOPIFY_CLIENT_SECRET: randomBytes(32).toString('hex'),
  SHOPIFY_POSTING_ENABLED: 'false',
};
const previous = { ...process.env };
Object.assign(process.env, config);
jest.retryTimes(0);

/** Restores the host configuration after the isolated flow. */
function restoreConfiguration() {
  for (const name of Object.keys(config)) {
    if (previous[name] === undefined) delete process.env[name];
    else process.env[name] = previous[name];
  }
  jest.restoreAllMocks();
}
afterAll(restoreConfiguration);

/** Reads a channel through normal workspace permissions and wire serialization. */
async function channel(path = route) {
  const response = await request(app.getHttpServer())
    .get(path)
    .set(authHeaders())
    .expect(200);
  return snakeToCamel<SalesChannelDto>(response.body);
}

/** Generates a signed Shopify Admin session independent of the accounting user's JWT. */
async function session() {
  const token = await new SignJWT({ dest: origin })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(config.SHOPIFY_CLIENT_ID)
    .setIssuer(origin + '/admin')
    .setSubject('123')
    .setIssuedAt()
    .setNotBefore(0)
    .setExpirationTime('1m')
    .sign(Buffer.from(config.SHOPIFY_CLIENT_SECRET));
  return 'Bearer ' + token;
}

/** Sends a signed raw webhook with the nullable domain used by Shopify's uninstall example. */
function uninstall(when: number, secret = config.SHOPIFY_CLIENT_SECRET) {
  const raw = JSON.stringify({ id: 777, myshopify_domain: null });
  const signature = createHmac('sha256', secret).update(raw).digest('base64');
  return request(app.getHttpServer())
    .post(route + '/webhooks/uninstalled')
    .set('Content-Type', 'application/json')
    .set('X-Shopify-Hmac-Sha256', signature)
    .set('X-Shopify-Topic', 'app/uninstalled')
    .set('X-Shopify-Shop-Domain', shop)
    .set('X-Shopify-Triggered-At', new Date(when).toISOString())
    .send(raw);
}

/** Exercises real session checks, Redis, both databases and native accounting with simulated provider reads. */
async function importShopifyOrder() {
  const initial = await channel();
  expect(initial).toMatchObject({
    provider: 'shopify',
    configured: true,
    status: 'disconnected',
    canPost: false,
  });
  if (initial.storeUrl) expect(initial.storeUrl).toBe(origin);
  const woo = await channel('/sales-channels/woocommerce');
  const { version, currency } = initial;
  const data = shopifyOrderFixture(currency);
  const { order } = data;
  const date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const paid = date + 'T12:00:00Z';
  const suffix = randomInt(10000000, 99999999);
  order.id += suffix;
  order.transactions[0].id += suffix;
  order.updatedAt = order.createdAt = order.transactions[0].processedAt = paid;

  const api = app.get(ShopifyApi);
  jest.spyOn(api, 'owner').mockResolvedValue(data.shop.id);
  const grant = {
    accessToken: randomUUID(),
    refreshToken: randomUUID(),
    expiresAt: Date.now() + 1000,
    refreshExpiresAt: Date.now() + 3600000,
  };
  const authorize = jest.spyOn(api, 'authorize').mockResolvedValue(grant);
  const refresh = jest.spyOn(api, 'refresh').mockResolvedValue({
    ...grant,
    accessToken: randomUUID(),
    refreshToken: randomUUID(),
    expiresAt: Date.now() + 3600000,
  });
  jest
    .spyOn(api, 'probe')
    .mockRejectedValueOnce(new BadGatewayException())
    .mockResolvedValue(data.shop.id);
  const queryShopify = jest.spyOn(api, 'query').mockImplementation(
    /** Return a complete index page and the matching order for preview and approval. */
    async (_session, query) =>
      query.includes('ShopifyOrderIndex')
        ? {
            orders: {
              nodes: [{ id: order.id, updatedAt: order.updatedAt }],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          }
        : data,
  );
  const page = await request(app.getHttpServer())
    .get(route + '/app')
    .query({ shop })
    .expect(200);
  expect(page.headers['content-security-policy']).toContain(
    'frame-ancestors ' + origin,
  );
  expect(page.text).not.toContain(config.SHOPIFY_CLIENT_SECRET);
  await request(app.getHttpServer())
    .post(route + '/app/session')
    .expect(401);
  const bearer = await session();
  /** Calls the public embedded app with only Shopify authorization. */
  function embedded(path: string, code?: string) {
    return request(app.getHttpServer())
      .post(route + '/app/' + path)
      .set('Authorization', bearer)
      .send(code ? { code } : {});
  }
  await embedded('session').expect(200, { shop });
  const {
    body: { code },
  } = await post(route + '/pair', { version }).expect(200);
  const {
    body: { code: second },
  } = await post(route + '/pair', { version }).expect(200);
  const pairing = { code, version };
  await post(route + '/pair/check', pairing).expect(400);
  const inspection = await embedded('inspect', code).expect(200);
  expect(inspection.body).toMatchObject({ shop, organization: orgainzationId });
  await embedded('approve', code).expect(200);
  await embedded('inspect', second).expect(200);
  await embedded('approve', second).expect(409);
  const service = app.get(ShopifyPairingService);
  await expect(
    service.approved(code, {
      organization: orgainzationId,
      userId: -1,
      version,
    }),
  ).rejects.toThrow(/invalid/);
  await expect(
    service.approved(code, {
      organization: 'another',
      userId: authenticatedUserId,
      version,
    }),
  ).rejects.toThrow(/invalid/);
  await post(route + '/pair/check', pairing).expect(200, { shop });
  await post(route + '/connect', pairing).expect(502);
  const connected = await post(route + '/connect', pairing).expect(200);
  try {
    expect(connected.text).not.toContain(grant.accessToken);
    expect(connected.text).not.toContain(grant.refreshToken);
    await post(route + '/connect', pairing).expect(400);
    await post(route + '/pair', { version: connected.body.version }).expect(
      409,
    );
    await embedded('approve', second).expect(409);
    expect(authorize).toHaveBeenCalledTimes(1);
    const db = await getTenantDb();
    const saved = await SalesChannel.query(db).findOne({ provider: 'shopify' });
    expect(saved.externalShopId).toBe(data.shop.id);
    expect(saved.credentials).toMatch(/^v1:/);
    expect(saved.credentials).not.toContain(grant.refreshToken);
    await uninstall(Date.now(), 'incorrect').expect(401);
    await uninstall(Date.now() - 60000).expect(200);
    const window = { from_date: date, to_date: date };
    const paused = await post(route + '/status', {
      status: 'paused',
      version: saved.version,
    }).expect(200);
    await post(route + '/pair', { version: paused.body.version }).expect(409);
    await post(route + '/preview', window).expect(409);
    expect(queryShopify).not.toHaveBeenCalled();
    const resumed = await post(route + '/status', {
      status: 'connected',
      version: paused.body.version,
    }).expect(200);

    /** Retrieves the one order in the workspace's latest preview. */
    async function preview() {
      const res = await post(route + '/preview', window).expect(200);
      const view = snakeToCamel<SalesChannelDto>(res.body);
      expect(view.records).toHaveLength(1);
      return view.records[0];
    }
    const draft = await preview();
    expect(refresh).toHaveBeenCalledWith(shop, grant.refreshToken);
    // Incomplete reads must leave the last successful preview available for review.
    queryShopify.mockRejectedValueOnce(new BadGatewayException());
    await post(route + '/preview', window).expect(502);
    expect((await channel()).records).toEqual([draft]);
    const rate = draft.lines[0].rateId;
    expect(draft.taxLabels[rate]).toContain('VAT (10%)');
    const customerId = await createCustomer(currency);
    const clearing = await createBankAccount();
    const sales = await post('/accounts', {
      accountType: 'income',
      name: 'Shopify ' + randomUUID(),
      code: randomBytes(3).toString('hex').toUpperCase(),
    }).expect(201);
    await request(app.getHttpServer())
      .put(route + '/mappings')
      .set(authHeaders())
      .send({
        version: resumed.body.version,
        customer_id: customerId,
        sales_account_id: sales.body.id,
        shipping_account_id: sales.body.id,
        fee_account_id: sales.body.id,
        confirm_non_inventory: true,
        gateways: [
          { method: 'shopify_payments', clearing_account_id: clearing },
        ],
        taxes: [{ rate_id: rate, tax_rate_id: await createTaxRate(10) }],
      })
      .expect(200);
    const record = await preview();
    expect(record).toMatchObject({
      status: 'ready',
      issues: [],
      orderId: order.id,
      transactionId: order.transactions[0].id,
      total: 110,
      tax: 10,
      date,
    });
    const path = route + '/records/' + record.id + '/action';
    const approval = {
      action: 'post',
      confirmed: true,
      revision: record.revision,
    };
    await post(path, approval).expect(403);
    process.env.SHOPIFY_POSTING_ENABLED = 'true';
    order.test = true;
    await post(path, approval).expect(409);
    expect(await db('sales_invoices').where({ customerId })).toHaveLength(0);
    order.test = false;
    const [first, concurrent] = await Promise.all([
      post(path, approval).expect(200),
      post(path, approval).expect(200),
    ]);
    const [posted] = snakeToCamel<SalesChannelDto>(first.body).records;
    expect(posted).toMatchObject({
      status: 'posted',
      issues: [],
      invoiceId: expect.any(Number),
      paymentId: expect.any(Number),
    });
    expect(snakeToCamel<SalesChannelDto>(concurrent.body).records[0]).toEqual(
      posted,
    );
    await post(path, approval).expect(200);
    expect(await db('sales_invoices').where({ customerId })).toHaveLength(1);
    expect(await db('payment_receives').where({ customerId })).toHaveLength(1);
    const invoice = await fetchLegs('SaleInvoice', posted.invoiceId, 'accrual');
    expect(sumDebits(invoice)).toBe(110);
    expect(sumCredits(invoice)).toBe(110);
    const payment = await fetchLegs(
      'PaymentReceive',
      posted.paymentId,
      'accrual',
    );
    expect(payment).toContainEqual(
      expect.objectContaining({ accountId: clearing, debit: { amount: 110 } }),
    );
    expect(sumCredits(payment)).toBe(110);
    order.refunds.push({ id: 'gid://shopify/Refund/1', processedAt: paid });
    order.totalRefundedSet = shopifyMoney('20', currency);
    const refunded = await preview();
    expect(refunded).toMatchObject({
      status: 'posted',
      invoiceId: posted.invoiceId,
      paymentId: posted.paymentId,
      refundTotal: 20,
    });
    expect(refunded.issues).toContainEqual(expect.stringMatching(/refund/i));
    expect(refresh).toHaveBeenCalledTimes(1);
    await uninstall(Date.now()).expect(200);
    await uninstall(Date.now()).expect(200);
    expect(
      await ShopifyInstallation.query().findOne({ shopId: data.shop.id }),
    ).toBeUndefined();
    expect(await SalesChannel.query(db).findById(saved.id)).toMatchObject({
      status: 'disconnected',
      credentials: null,
    });
    expect(await channel('/sales-channels/woocommerce')).toEqual(woo);
  } finally {
    const state = await channel();
    if (state.status !== 'disconnected' && state.storeUrl === origin)
      await post(route + '/status', {
        version: state.version,
        status: 'disconnected',
      }).expect(200);
  }
}

it(
  'pairs the owner, posts one sale and payment, flags refunds and removes access on uninstall',
  importShopifyOrder,
);
