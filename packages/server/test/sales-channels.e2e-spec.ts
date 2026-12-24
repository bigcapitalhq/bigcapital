import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { RedisService } from '@liaoliaots/nestjs-redis';
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
} from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import type { Job } from 'bullmq';
import request = require('supertest');
import { snakeToCamel } from '@/common/interceptors/serialize.interceptor';
import { CreatePaymentReceivedService } from '@/modules/PaymentReceived/commands/CreatePaymentReceived.serivce';
import { CreateRefundCreditNoteService } from '@/modules/CreditNoteRefunds/commands/CreateRefundCreditNote.service';
import { WooCommerceAuthorizationService } from '@/modules/EE/SalesChannels/WooCommerce/WooCommerceAuthorization.service';
import { WooCommerceSyncProcessor } from '@/modules/EE/SalesChannels/WooCommerce/WooCommerceSync.processor';
import {
  SYNC_JOB,
  WooCommerceSyncQueue,
  type WooCommerceSyncChange,
  type WooCommerceSyncJob,
} from '@/modules/EE/SalesChannels/WooCommerce/WooCommerceSyncQueue.service';
import { WooCommerceScanLimit } from '@/modules/EE/SalesChannels/WooCommerce/WooCommerce.client';
import type { SalesChannelDto } from '@/modules/SalesChannels/SalesChannel.dto';
import {
  WooCommerceClient,
  type WooOrder,
  type WooRefund,
} from '@/modules/EE/SalesChannels/WooCommerce';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { app, orgainzationId } from './init-app-test';
import {
  authHeaders,
  createCustomer,
  createTaxRate,
  fetchLegs,
  getBaseCurrency,
  sumCredits,
  sumDebits,
} from './_utils/gl';
import { createBankAccount, getTenantDb, post } from './_utils/reconciliation';

/** Exercise the licensed connector workflow while retaining the real permissions and feature guards. */
beforeEach(function enableConnectorLicense() {
  jest
    .spyOn(app.get(EnterpriseLicenseService), 'hasAccess')
    .mockReturnValue(true);
  jest
    .spyOn(app.get(WooCommerceSyncQueue), 'enqueueTenant')
    .mockResolvedValue(undefined);
});

/** Runs the tenant job on demand so no test relies on the wall clock or a shared worker. */
async function runSync(change?: WooCommerceSyncChange) {
  const processor = await app.resolve(WooCommerceSyncProcessor);
  return processor.process({
    name: SYNC_JOB,
    data: { organizationId: orgainzationId, change },
    attemptsMade: 0,
    opts: { attempts: 3 },
  } as Job<WooCommerceSyncJob>);
}

const route = '/sales-channels/woocommerce';
const authorize = route + '/authorize';
const finish = authorize + '/finish';
const storeUrl = 'https://sales-channels-e2e.example.test';
const baseUrl = 'https://books.example.test';
const callbackUrl = 'https://api.example.test/api' + authorize + '/callback';
const previousEnv = {
  SALES_CHANNELS_ENCRYPTION_KEY: process.env.SALES_CHANNELS_ENCRYPTION_KEY,
  BASE_URL: process.env.BASE_URL,
  WOOCOMMERCE_AUTH_CALLBACK_URL: process.env.WOOCOMMERCE_AUTH_CALLBACK_URL,
  WOOCOMMERCE_WEBHOOK_URL: process.env.WOOCOMMERCE_WEBHOOK_URL,
};
process.env.SALES_CHANNELS_ENCRYPTION_KEY = randomBytes(32).toString('base64');
process.env.BASE_URL = baseUrl;
process.env.WOOCOMMERCE_AUTH_CALLBACK_URL = callbackUrl;
process.env.WOOCOMMERCE_WEBHOOK_URL = '';
const webhookBase = 'https://api.example.test/api' + route + '/webhooks/';

/** Simulates WooCommerce calling back synchronously on each webhook creation. */
function mockWebhooks() {
  const client = app.get(WooCommerceClient);
  let nextId = 20;
  const create = jest.spyOn(client, 'createWebhook').mockImplementation(
    /** Deliver the initial form ping through the public API before returning an ID. */
    async (_store, _credentials, _topic, url) => {
      expect(url.startsWith(webhookBase)).toBe(true);
      const id = ++nextId;
      await request(app.getHttpServer())
        .post(new URL(url).pathname.slice(4))
        .type('form')
        .send({ webhook_id: id })
        .expect(200);
      return id;
    },
  );
  const remove = jest
    .spyOn(client, 'deleteWebhook')
    .mockResolvedValue(undefined);
  return { create, remove };
}

/** Restores the process environment even if application startup or the fixture fails. */
function restoreFixture() {
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

/** Starts each Jest retry with a clean WooCommerce client. */
function restoreClient() {
  jest.restoreAllMocks();
}
afterEach(restoreClient);
afterAll(restoreFixture);

/** Overrides only the metadata returned to this test without changing the organization. */
function useBaseCurrency(currency: string) {
  const getTenant = TenancyContext.prototype.getTenant;
  jest.spyOn(TenancyContext.prototype, 'getTenant').mockImplementation(
    /** Keep the normal request-scoped tenant lookup and its Objection query builder. */
    function (this: TenancyContext, withMetadata) {
      return getTenant.call(this, withMetadata).runAfter(
        /** Set the base currency on this query's in-memory metadata. */
        (tenant) => {
          if (tenant?.metadata) tenant.metadata.baseCurrency = currency;
          return tenant;
        },
      );
    },
  );
}

/** Builds a paid order with a coupon, two units of merchandise and taxable shipping. */
function paidOrder(currency: string, date: string): WooOrder {
  const id = randomInt(100000000, 1000000000);
  const timestamp = date + 'T12:00:00';
  const dinars = currency === 'LYD';
  const itemTax = dinars ? '9.001' : '9.00';
  const totalTax = dinars ? '10.001' : '10.00';
  return {
    id,
    number: String(id),
    status: 'completed',
    currency,
    customer_id: 0,
    date_created_gmt: timestamp,
    date_modified_gmt: timestamp,
    date_paid_gmt: timestamp,
    date_completed_gmt: timestamp,
    payment_method: 'woocommerce_payments',
    payment_method_title: 'WooPayments',
    transaction_id: 'ch_' + randomUUID().replace(/-/g, ''),
    prices_include_tax: false,
    total: dinars ? '110.011' : '110.00',
    total_tax: totalTax,
    discount_total: '10.00',
    shipping_total: '10.00',
    shipping_tax: '1.00',
    line_items: [
      {
        id: 1,
        name: 'Workshop access',
        product_id: 23,
        variation_id: 0,
        sku: 'WK-23',
        quantity: 2,
        subtotal: dinars ? '100.010' : '100.00',
        subtotal_tax: totalTax,
        total: dinars ? '90.010' : '90.00',
        total_tax: itemTax,
        taxes: [{ id: 7, subtotal: totalTax, total: itemTax }],
      },
    ],
    shipping_lines: [
      {
        id: 2,
        method_id: 'flat_rate',
        method_title: 'Delivery',
        total: '10.00',
        total_tax: '1.00',
        taxes: [{ id: 7, total: '1.00' }],
      },
    ],
    tax_lines: [
      {
        id: 3,
        rate_id: 7,
        label: 'VAT',
        compound: false,
        rate_percent: 10,
        tax_total: itemTax,
        shipping_tax_total: '1.00',
      },
    ],
    coupon_lines: [{ id: 4, code: 'SAVE10', discount: '10.00' }],
    fee_lines: [],
    refunds: [],
  };
}

/** Reads the channel through the public API and normalizes the response keys. */
async function state(): Promise<SalesChannelDto> {
  const response = await request(app.getHttpServer())
    .get(route)
    .set(authHeaders())
    .expect(200);
  return snakeToCamel(response.body);
}

/** Removes only this fixture's credentials while preserving the store's order history. */
async function disconnectTestStore() {
  const current = await state();
  if (current.storeUrl === storeUrl && current.status !== 'disconnected') {
    await post(route + '/status', {
      version: current.version,
      status: 'disconnected',
    }).expect(200);
  }
}

/** Verifies the native approval link and prepares separate store and browser requests. */
async function beginAuthorization(version: number) {
  const response = await post(authorize, {
    store_url: storeUrl,
    name: 'Native WooCommerce',
    version,
  }).expect(200);
  const { authorization_url, flow_id, verifier } = response.body;
  expect(flow_id).toMatch(/^[a-f0-9]{64}$/);
  expect(verifier).toMatch(/^[a-f0-9]{64}$/);
  expect(authorization_url).not.toContain(verifier);
  const url = new URL(authorization_url);
  expect(url.origin).toBe(storeUrl);
  expect(url.pathname).toMatch(/^\/wc-auth\/v1\/authorize\/?$/);
  expect(url.searchParams.get('scope')).toBe('read_write');
  expect(url.searchParams.get('user_id')).toBe(flow_id);
  expect(url.searchParams.get('callback_url')).toBe(callbackUrl);
  expect(new URL(url.searchParams.get('return_url')).origin).toBe(baseUrl);
  return {
    callback: {
      key_id: 1,
      user_id: flow_id,
      consumer_key: 'ck_' + randomBytes(20).toString('hex'),
      consumer_secret: 'cs_' + randomBytes(20).toString('hex'),
      key_permissions: 'read_write',
    },
    approval: { flow_id, verifier, approved: true },
  };
}

/** Simulates WooCommerce sending keys without a session or organization header. */
function deliverKeys(body: object) {
  return request(app.getHttpServer())
    .post(authorize + '/callback')
    .send(body);
}

/** Requires both a valid store callback and the authenticated browser's one-time verifier. */
async function authorizeStore() {
  const { create, remove } = mockWebhooks();
  await post(route + '/connect', {}).expect(404);
  const initial = await state();
  if (initial.storeUrl) expect(initial.storeUrl).toBe(storeUrl);
  const probe = jest
    .spyOn(app.get(WooCommerceClient), 'probe')
    .mockResolvedValue(undefined);
  await request(app.getHttpServer())
    .post(authorize)
    .send({
      store_url: storeUrl,
      name: 'Native WooCommerce',
      version: initial.version,
    })
    .expect(401);
  const { callback, approval } = await beginAuthorization(initial.version);
  const stale = await beginAuthorization(initial.version);
  try {
    await post(finish, approval).expect(400);
    await deliverKeys({
      ...callback,
      user_id: randomBytes(32).toString('hex'),
    }).expect(400);
    await deliverKeys({ ...callback, key_permissions: 'read' }).expect(400);
    const invalid = await deliverKeys({
      ...callback,
      consumer_secret: callback.consumer_secret + '!',
    }).expect(400);
    const accepted = await deliverKeys(callback).expect(200);
    const replay = await deliverKeys(callback).expect(400);
    for (const response of [invalid, accepted, replay]) {
      expect(response.text).not.toContain(callback.consumer_key);
      expect(response.text).not.toContain(callback.consumer_secret);
    }
    await deliverKeys(stale.callback).expect(200);
    await request(app.getHttpServer()).post(finish).send(approval).expect(401);
    const malformed = await post(finish, {
      ...approval,
      verifier: approval.verifier + '!',
    }).expect(400);
    expect(malformed.text).not.toContain(approval.verifier);
    await post(finish, {
      ...approval,
      verifier: stale.approval.verifier,
    }).expect(400);
    expect(probe).not.toHaveBeenCalled();
    expect(await state()).toEqual(initial);

    const connected = await post(finish, approval).expect(200);
    expect(connected.body).toMatchObject({
      store_url: storeUrl,
      name: 'Native WooCommerce',
      webhooks_enabled: true,
      orders_changed: false,
      status: 'connected',
      version: initial.version + 1,
    });
    expect(connected.text).not.toContain(callback.consumer_key);
    expect(connected.text).not.toContain(callback.consumer_secret);
    expect(connected.text).not.toContain(approval.verifier);
    expect(create).toHaveBeenCalledTimes(2);
    const [, , topic, url, secret] = create.mock.calls[0];
    expect(topic).toBe('order.created');
    expect(create.mock.calls[1].slice(2)).toEqual([
      'order.updated',
      url,
      secret,
    ]);
    expect(connected.text).not.toContain(secret);
    expect(connected.text).not.toContain(url);
    expect(remove).not.toHaveBeenCalled();
    expect(probe).toHaveBeenCalledWith(
      storeUrl,
      expect.objectContaining({
        consumerKey: callback.consumer_key,
        consumerSecret: callback.consumer_secret,
        signed: true,
      }),
    );
    await post(finish, approval).expect(400);
    await post(finish, stale.approval).expect(409);
    expect(probe).toHaveBeenCalledTimes(1);
    expect((await state()).version).toBe(connected.body.version);
  } finally {
    await disconnectTestStore();
  }
  expect(remove).toHaveBeenCalledTimes(2);
  expect((await state()).webhooksEnabled).toBe(false);
}
it(
  'connects only once after the store callback and authenticated browser confirmation',
  authorizeStore,
);

/** Verifies raw signatures, tenant isolation, idempotence and notification lifetime. */
async function orderNotifications() {
  const { create, remove } = mockWebhooks();
  const client = app.get(WooCommerceClient);
  const enqueue = jest.mocked(app.get(WooCommerceSyncQueue).enqueueTenant);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  const orders = jest.spyOn(client, 'orders').mockResolvedValue([]);
  jest.spyOn(client, 'refunds').mockResolvedValue([]);
  const initial = await state();
  const { callback, approval } = await beginAuthorization(initial.version);
  await deliverKeys(callback).expect(200);
  await post(finish, approval).expect(200);
  const [, , topic, url, secret] = create.mock.calls[0];
  const path = new URL(url).pathname.slice(4);
  const payload = '{ "id": 91, "order_key": "private" }';
  const date = new Date().toISOString().slice(0, 10);
  const window = { from_date: date, to_date: date };

  /** Signs the exact wire bytes and supplies an unrelated tenant header to exercise routing. */
  function notify(body = payload, signed = body) {
    return request(app.getHttpServer())
      .post(path)
      .set('organization-id', 'unrelated-workspace')
      .set(
        'X-WC-Webhook-Signature',
        createHmac('sha256', secret).update(signed).digest('base64'),
      )
      .set('X-WC-Webhook-Topic', topic)
      .set('X-WC-Webhook-ID', '21')
      .type('json')
      .send(body);
  }

  try {
    const connected = await state();
    expect(enqueue).toHaveBeenCalledWith(orgainzationId);
    enqueue.mockClear();
    await notify(payload, JSON.stringify(JSON.parse(payload))).expect(403);
    await notify('{"id":0}').expect(400);
    const malformed = await notify('{"private-order":').expect(400);
    expect(malformed.text).not.toContain('private-order');
    await notify().set('X-WC-Webhook-ID', '22').expect(403);
    await notify().set('X-WC-Webhook-Topic', 'customer.created').expect(403);
    await request(app.getHttpServer()).post(path).send({ id: 91 }).expect(403);
    await request(app.getHttpServer())
      .post(path)
      .type('form')
      .send({ webhook_id: 21, id: 91 })
      .expect(400);
    expect(await state()).toEqual(connected);
    expect(enqueue).not.toHaveBeenCalled();
    await notify().expect(200);
    await notify().expect(200);
    expect(await state()).toEqual({ ...connected, ordersChanged: true });
    const change = enqueue.mock.calls[0][1];
    expect(change).toEqual({
      orderId: '91',
      marker: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(enqueue).toHaveBeenCalledWith(orgainzationId, change);
    const order = { ...paidOrder('USD', date), id: 91, number: '91' };
    const fetchOrder = jest.spyOn(client, 'order').mockResolvedValue(order);
    await runSync(change);
    const updated = await state();
    expect(updated.ordersChanged).toBe(false);
    expect(updated.records).toContainEqual(
      expect.objectContaining({ number: '91', total: 110 }),
    );
    expect(fetchOrder).toHaveBeenCalledWith(storeUrl, expect.anything(), '91');
    await runSync(change);
    expect((await state()).records).toEqual(updated.records);
    expect(orders).not.toHaveBeenCalled();
    orders.mockImplementationOnce(
      /** An event received during a scan still needs a later refresh. */
      async () => {
        await notify(JSON.stringify({ id: 92, meta_data: 'x'.repeat(150_000) }))
          .set('X-WC-Webhook-ID', '22')
          .set('X-WC-Webhook-Topic', 'order.updated')
          .expect(200);
        return [];
      },
    );
    const first = await post(route + '/preview', window).expect(200);
    expect(first.body.orders_changed).toBe(true);
    const next = await post(route + '/preview', window).expect(200);
    expect(next.body.orders_changed).toBe(false);
    const paused = await post(route + '/status', {
      version: next.body.version,
      status: 'paused',
    }).expect(200);
    enqueue.mockClear();
    await notify().expect(200);
    expect(enqueue).not.toHaveBeenCalled();
    await runSync(change);
    expect(fetchOrder).toHaveBeenCalledTimes(2);
    expect((await state()).ordersChanged).toBe(false);
    const reconnect = await beginAuthorization(paused.body.version);
    await deliverKeys(reconnect.callback).expect(200);
    await post(finish, reconnect.approval).expect(200);
    expect(remove).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[2][3]).not.toEqual(url);
    expect(create.mock.calls[2][4]).not.toEqual(secret);
    await notify().expect(403);
  } finally {
    await disconnectTestStore();
  }
  expect(remove).toHaveBeenCalledTimes(4);
  await notify().expect(403);
}
it(
  'accepts signed order changes only on the current connection and preserves in-flight changes',
  orderNotifications,
);

/** Proves a store without reachable webhooks still reads orders and late refunds without posting. */
async function scheduledSync() {
  const { create, remove } = mockWebhooks();
  create.mockResolvedValueOnce(25);
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  const orders = jest.spyOn(client, 'orders').mockResolvedValue([]);
  const refunds = jest.spyOn(client, 'refunds').mockResolvedValue([]);
  const date = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  const original = paidOrder('USD', date);
  const incoming = paidOrder('USD', date);
  const lookup = jest.spyOn(client, 'order').mockResolvedValue(original);
  const db = await getTenantDb();
  const initial = await state();
  const { callback, approval } = await beginAuthorization(initial.version);
  await deliverKeys(callback).expect(200);
  const connection = await post(finish, approval).expect(200);
  const binding = { provider: 'woocommerce' };
  /** Reads the persisted polling boundary independently of the last preview time. */
  async function cursor() {
    const row = await db('sales_channels').where(binding).first('syncCursor');
    return row.syncCursor;
  }
  try {
    expect(connection.body).toMatchObject({
      status: 'connected',
      webhooks_enabled: false,
    });
    expect(remove).toHaveBeenCalledTimes(1);
    expect(app.get(WooCommerceSyncQueue).enqueueTenant).toHaveBeenCalledWith(
      orgainzationId,
    );
    await db('sales_channels').where(binding).update({ syncCursor: null });
    orders.mockResolvedValueOnce([original]);
    await post(route + '/preview', { from_date: date, to_date: date }).expect(
      200,
    );
    expect(await cursor()).toBeNull();
    const [record] = (await state()).records;
    await post(route + '/records/' + record.id + '/action', {
      action: 'exclude',
      revision: record.revision,
    }).expect(200);
    const [excluded] = (await state()).records;
    orders.mockClear();
    refunds.mockClear();
    orders.mockResolvedValueOnce([incoming]);
    await runSync();
    expect(orders).toHaveBeenCalledTimes(1);
    expect(refunds).toHaveBeenCalledTimes(1);
    const [, , from, to] = orders.mock.calls[0];
    expect(to.getTime() - from.getTime()).toBe(86400000);
    expect(await cursor()).toBe(to.getTime() / 1000);
    const after = await state();
    expect(after.lastSyncAt).toBeTruthy();
    expect(after.records).toHaveLength(2);
    expect(after.records).toContainEqual(excluded);
    expect(after.records[0].orderId).toBe(String(incoming.id));
    expect(after.records[0].issues.join(' ')).not.toContain(
      'outside the selected date range',
    );
    expect(after.records[0].invoiceId).toBeUndefined();
    expect(after.records[0].paymentId).toBeUndefined();

    const position = Math.floor(Date.now() / 1000) - 900;
    await db('sales_channels').where(binding).update({ syncCursor: position });
    refunds.mockRejectedValueOnce(new Error('Store unavailable'));
    await expect(runSync()).rejects.toThrow('WooCommerce order sync failed.');
    expect(await cursor()).toBe(position);
    expect((await state()).records).toEqual(after.records);
    refunds.mockResolvedValueOnce([
      {
        id: 57,
        parent_id: original.id,
        amount: '12.00',
        date_created_gmt: new Date().toISOString(),
        refunded_payment: true,
        line_items: [],
      },
    ]);
    await runSync();
    expect(orders.mock.calls[2][2].getTime()).toBe((position - 60) * 1000);
    expect(lookup).toHaveBeenCalledWith(
      storeUrl,
      expect.anything(),
      String(original.id),
    );
    const completed = await state();
    expect(completed.records).toContainEqual(
      expect.objectContaining({
        id: excluded.id,
        status: 'excluded',
        refundTotal: 12,
      }),
    );
    expect(completed.records).toContainEqual(after.records[0]);
    await db('sales_channels').where(binding).update({ syncCursor: position });
    orders
      .mockRejectedValueOnce(new WooCommerceScanLimit())
      .mockRejectedValueOnce(new WooCommerceScanLimit());
    const start = orders.mock.calls.length;
    await runSync();
    const chunks = orders.mock.calls.slice(start + 2);
    expect(chunks).toHaveLength(2);
    expect(chunks[0][2].getTime()).toBe(position * 1000);
    expect(chunks[0][3]).toEqual(chunks[1][2]);
    expect(await cursor()).toBe(chunks[1][3].getTime() / 1000);
    expect((await state()).records).toEqual(completed.records);

    const paused = await post(route + '/status', {
      version: completed.version,
      status: 'paused',
    }).expect(200);
    await db('sales_channels').where(binding).update({ syncCursor: position });
    orders.mockClear();
    await runSync();
    expect(orders).not.toHaveBeenCalled();
    expect(await cursor()).toBe(position);
    const enqueue = jest.mocked(app.get(WooCommerceSyncQueue).enqueueTenant);
    enqueue.mockClear();
    await post(route + '/status', {
      version: paused.body.version,
      status: 'connected',
    }).expect(200);
    expect(enqueue).toHaveBeenCalledWith(orgainzationId);
  } finally {
    await disconnectTestStore();
  }
  await runSync();
  expect(orders).not.toHaveBeenCalled();
}
it(
  'merges scheduled changes, retries failures and catches up without webhooks',
  scheduledSync,
);

/** Rolls back both hooks when the store reports success without reaching the delivery endpoint. */
async function failedRegistration() {
  const { create, remove } = mockWebhooks();
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  const initial = await state();
  const first = await beginAuthorization(initial.version);
  await deliverKeys(first.callback).expect(200);
  await post(finish, first.approval).expect(200);
  try {
    const connected = await state();
    const retry = await beginAuthorization(connected.version);
    await deliverKeys(retry.callback).expect(200);
    create
      .mockImplementationOnce(create.getMockImplementation())
      .mockResolvedValueOnce(24);
    await post(finish, retry.approval).expect(502);
    expect(await state()).toEqual(connected);
    expect(remove).toHaveBeenCalledTimes(2);
    for (const [, , id, url] of remove.mock.calls) {
      expect([23, 24]).toContain(id);
      expect(url).toBe(create.mock.calls[2][3]);
    }
  } finally {
    await disconnectTestStore();
  }
}
it(
  'leaves the original connection untouched if webhook delivery cannot be verified',
  failedRegistration,
);

/** Cancels an authorization without connecting the store or accepting a delayed delivery. */
async function cancelAuthorization() {
  const initial = await state();
  const probe = jest
    .spyOn(app.get(WooCommerceClient), 'probe')
    .mockResolvedValue(undefined);
  const { callback, approval } = await beginAuthorization(initial.version);
  await post(finish, { ...approval, approved: false }).expect(200);
  await deliverKeys(callback).expect(400);
  await post(finish, approval).expect(400);
  expect(probe).not.toHaveBeenCalled();
  expect(await state()).toEqual(initial);
}
it(
  'rejects late credentials after cancellation and leaves the store unchanged',
  cancelAuthorization,
);

/** Exercises the real Redis transitions across competing requests and an expired grant. */
async function isolateAuthorization() {
  const initial = await state();
  expect(initial.authorizationAvailable).toBe(true);
  const { callback, approval } = await beginAuthorization(initial.version);
  const redis = app.get(RedisService).getOrThrow();
  const key =
    'sales-channels:woocommerce:approval:' +
    createHash('sha256').update(approval.flow_id).digest('hex');
  const ttl = await redis.pttl(key);
  expect(ttl).toBeGreaterThan(0);
  const results = await Promise.all([
    deliverKeys(callback),
    deliverKeys(callback),
  ]);
  expect([results[0].status, results[1].status].sort()).toEqual([200, 400]);
  const ready = await redis.get(key);
  expect(ready).toBeTruthy();
  expect(ready).not.toContain(callback.consumer_key);
  expect(ready).not.toContain(callback.consumer_secret);
  expect(ready).not.toContain(approval.verifier);
  expect(await redis.pttl(key)).toBeLessThanOrEqual(ttl);
  const service = app.get(WooCommerceAuthorizationService);
  await expect(
    service.finish(
      { flowId: approval.flow_id, verifier: approval.verifier, approved: true },
      'different administrator',
    ),
  ).rejects.toThrow('invalid or expired');
  expect(await redis.get(key)).toBe(ready);
  await redis.pexpire(key, 0);
  await post(finish, approval).expect(400);
  await deliverKeys(callback).expect(400);
  expect(await state()).toEqual(initial);
}
it(
  'expires staged grants and binds them to their owner even with a valid verifier',
  isolateAuthorization,
);

/** Checks posting, rollback and replay using native tenant records and a simulated store. */
async function approveSale(currency = '', cashOnDelivery = false) {
  if (currency) useBaseCurrency(currency);
  const initial = await state();
  // Never reconfigure an unrelated store when reusing an existing test tenant.
  if (initial.storeUrl) expect(initial.storeUrl).toBe(storeUrl);
  const date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const sale = paidOrder(currency || (await getBaseCurrency()), date);
  if (cashOnDelivery) {
    sale.payment_method = 'cod';
    sale.payment_method_title = 'Cash on delivery';
    sale.transaction_id = '';
  }
  expect(initial.currency).toBe(sale.currency);
  const total = Number(sale.total);
  const tax = Number(sale.total_tax);
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  const orders = jest.spyOn(client, 'orders').mockResolvedValue([sale]);
  const refunds = jest.spyOn(client, 'refunds').mockResolvedValue([]);
  const reread = jest.spyOn(client, 'order').mockResolvedValue(sale);
  mockWebhooks();
  const { callback, approval: grant } = await beginAuthorization(
    initial.version,
  );
  await deliverKeys(callback).expect(200);
  const connection = await post(finish, grant).expect(200);

  try {
    expect(connection.text).not.toContain(callback.consumer_key);
    expect(connection.text).not.toContain(callback.consumer_secret);
    const depositAccountId = cashOnDelivery
      ? (
          await post('/accounts', {
            accountType: 'cash',
            name: 'Cash on delivery ' + randomUUID(),
            code: randomBytes(3).toString('hex').toUpperCase(),
          }).expect(201)
        ).body.id
      : await createBankAccount();
    const customerId = await createCustomer(sale.currency);
    const taxRateId = await createTaxRate(10);
    const db = await getTenantDb();
    const sales = await post('/accounts', {
      accountType: 'income',
      name: 'WooCommerce sales ' + randomUUID(),
      code: randomBytes(3).toString('hex').toUpperCase(),
    }).expect(201);
    const window = { from_date: date, to_date: date };
    const paused = await post(route + '/status', {
      version: connection.body.version,
      status: 'paused',
    }).expect(200);
    await post(route + '/preview', window).expect(409);
    expect(orders).not.toHaveBeenCalled();
    await post(route + '/status', {
      version: paused.body.version,
      status: 'connected',
    }).expect(200);
    const preview = await post(route + '/preview', window).expect(200);
    await request(app.getHttpServer())
      .put(route + '/mappings')
      .set(authHeaders())
      .send({
        version: preview.body.version,
        customer_id: customerId,
        sales_account_id: sales.body.id,
        shipping_account_id: sales.body.id,
        fee_account_id: sales.body.id,
        confirm_non_inventory: true,
        gateways: [
          {
            method: sale.payment_method,
            clearing_account_id: depositAccountId,
          },
        ],
        taxes: [{ rate_id: '7', tax_rate_id: taxRateId }],
      })
      .expect(200);

    /** Fetches the single order in the current preview, including its latest revision. */
    async function previewOrder() {
      const response = await post(route + '/preview', window).expect(200);
      const channel = snakeToCamel<SalesChannelDto>(response.body);
      expect(channel.records).toHaveLength(1);
      return channel.records[0];
    }

    const record = await previewOrder();
    expect(record).toMatchObject({
      orderId: String(sale.id),
      method: sale.payment_method,
      transactionId: sale.transaction_id,
      status: 'ready',
      currency: sale.currency,
      total,
      tax,
    });
    expect(reread).not.toHaveBeenCalled();
    const path = route + '/records/' + record.id + '/action';
    const approval = {
      action: 'post',
      confirmed: true,
      revision: record.revision,
    };
    if (!currency && !cashOnDelivery) {
      // A webhook can introduce a duplicate while the original approval dialog is open.
      const duplicate = {
        ...sale,
        id: sale.id + 1,
        number: String(sale.id + 1),
      };
      reread.mockResolvedValueOnce(duplicate);
      await runSync({ orderId: String(duplicate.id), marker: 'd'.repeat(64) });
      const register = await state();
      expect(register.records).toHaveLength(2);
      for (const order of register.records) {
        expect(order.status).toBe('review');
        expect(order.issues).toContain(
          'Multiple orders share the same payment reference.',
        );
      }
      await post(path, approval).expect(409);
      expect(await db('sales_invoices').where({ customerId })).toHaveLength(0);
    }
    await post(path, { ...approval, confirmed: false }).expect(400);
    await post(path, { action: 'exclude', revision: record.revision }).expect(
      200,
    );
    const excluded = await previewOrder();
    expect(excluded.status).toBe('excluded');
    await post(path, { ...approval, revision: excluded.revision }).expect(409);
    await post(path, { action: 'restore', revision: excluded.revision }).expect(
      200,
    );
    await post(path, approval).expect(409);
    const restored = (await state()).records[0];
    expect(restored.status).toBe('ready');
    reread.mockResolvedValueOnce({ ...sale, status: 'cancelled' });
    await post(path, { ...approval, revision: restored.revision }).expect(409);
    expect(await db('sales_invoices').where({ customerId })).toHaveLength(0);
    expect(await db('payment_receives').where({ customerId })).toHaveLength(0);

    const refreshed = await previewOrder();
    const confirmed = { ...approval, revision: refreshed.revision };
    // Simulate a failed collection after the invoice has been issued.
    const collect = jest
      .spyOn(CreatePaymentReceivedService.prototype, 'createPaymentReceived')
      .mockRejectedValueOnce(new ConflictException('Collection failed.'));
    await post(path, confirmed).expect(409);
    expect(collect).toHaveBeenCalledTimes(1);
    collect.mockRestore();
    expect(await db('sales_invoices').where({ customerId })).toHaveLength(0);
    expect(await db('payment_receives').where({ customerId })).toHaveLength(0);
    expect(
      await db('sales_channel_records')
        .where({ id: record.id })
        .first('invoiceId', 'paymentId', 'paymentClaim'),
    ).toEqual({ invoiceId: null, paymentId: null, paymentClaim: null });

    const [approved, concurrent] = await Promise.all([
      post(path, confirmed).expect(200),
      post(path, confirmed).expect(200),
    ]);
    const [posted] = snakeToCamel<SalesChannelDto>(approved.body).records;
    expect(posted).toMatchObject({
      status: 'posted',
      issues: [],
      invoiceId: expect.any(Number),
      paymentId: expect.any(Number),
    });
    expect(snakeToCamel<SalesChannelDto>(concurrent.body).records[0]).toEqual(
      posted,
    );
    const retry = await post(path, confirmed).expect(200);
    expect(snakeToCamel<SalesChannelDto>(retry.body).records[0]).toMatchObject({
      status: 'posted',
      invoiceId: posted.invoiceId,
      paymentId: posted.paymentId,
    });

    const invoice = await db('sales_invoices')
      .where({ customerId })
      .select(
        'id',
        'currencyCode',
        'balance',
        'paymentAmount',
        'taxAmountWithheld',
      );
    expect(invoice).toEqual([
      {
        id: posted.invoiceId,
        currencyCode: sale.currency,
        balance: sale.currency === 'LYD' ? 100.01 : 100,
        paymentAmount: total,
        taxAmountWithheld: tax,
      },
    ]);
    const payments = await db('payment_receives')
      .where({ customerId })
      .select(
        'id',
        'currencyCode',
        'amount',
        'depositAccountId',
        'referenceNo',
      );
    const { channelId } = await db('sales_channel_records')
      .where({ id: record.id })
      .first('channelId');
    const paymentReference = cashOnDelivery
      ? `WooCommerce ${channelId} #${sale.id} COD`
      : sale.transaction_id;
    expect(payments).toEqual([
      {
        id: posted.paymentId,
        currencyCode: sale.currency,
        amount: total,
        depositAccountId,
        referenceNo: paymentReference,
      },
    ]);
    const invoiceLegs = await fetchLegs(
      'SaleInvoice',
      posted.invoiceId,
      'accrual',
    );
    expect(sumCredits(invoiceLegs)).toBeCloseTo(total, 3);
    expect(sumDebits(invoiceLegs)).toBe(total);
    const credits = [];
    for (const leg of invoiceLegs)
      if (leg.credit.amount) credits.push(leg.credit.amount);
    expect(credits).toEqual(
      expect.arrayContaining([
        Number(sale.line_items[0].total),
        10,
        Number(sale.line_items[0].total_tax),
        1,
      ]),
    );
    for (const basis of ['cash', 'accrual'] as const) {
      const legs = await fetchLegs('PaymentReceive', posted.paymentId, basis);
      expect(sumCredits(legs)).toBeCloseTo(total, 3);
      expect(sumDebits(legs)).toBe(total);
      expect(legs).toContainEqual(
        expect.objectContaining({
          accountId: depositAccountId,
          debit: { amount: total },
        }),
      );
    }

    // A refund on a previously posted order must surface even outside the order scan.
    orders.mockResolvedValueOnce([]);
    refunds.mockResolvedValueOnce([
      {
        id: 555,
        parent_id: sale.id,
        date_created_gmt: sale.date_paid_gmt,
        amount: sale.currency === 'LYD' ? '20.001' : '20.00',
        refunded_payment: true,
        line_items: [],
      },
    ]);
    const refunded = await previewOrder();
    expect(refunded).toMatchObject({
      status: 'posted',
      invoiceId: posted.invoiceId,
      paymentId: posted.paymentId,
      refundTotal: sale.currency === 'LYD' ? 20.001 : 20,
    });
    expect(refunded.issues).toContainEqual(expect.stringMatching(/refund/i));
    expect((await previewOrder()).issues).toEqual([]);

    // Two cash orders with blank processor IDs must have independent references.
    // A different order cannot claim the same processor transaction.
    const next = { ...sale, id: sale.id + 1 };
    orders.mockResolvedValue([next]);
    reread.mockResolvedValue(next);
    const other = await previewOrder();
    // Invoices retain their source after the original order leaves the current preview.
    const detail = await request(app.getHttpServer())
      .get('/sale-invoices/' + posted.invoiceId)
      .set(authHeaders())
      .expect(200);
    expect(detail.body.sales_channel_provider).toBe('woocommerce');
    const list = await request(app.getHttpServer())
      .get('/sale-invoices')
      .set(authHeaders())
      .query({ search_keyword: detail.body.invoice_no })
      .expect(200);
    expect(list.body.data).toContainEqual(
      expect.objectContaining({
        id: posted.invoiceId,
        sales_channel_provider: 'woocommerce',
      }),
    );

    if (cashOnDelivery) {
      expect(other.status).toBe('ready');
    } else {
      expect(other.status).toBe('review');
      expect(other.issues).toContainEqual(expect.stringMatching(/reference/i));
      await post(route + '/records/' + other.id + '/action', {
        ...approval,
        revision: other.revision,
      }).expect(409);
    }
    // Keep the original claim even when someone changes the payment reference.
    await db('payment_receives')
      .where({ id: posted.paymentId })
      .update({
        referenceNo: cashOnDelivery
          ? `WooCommerce ${channelId} #${next.id} COD`
          : 'edited-' + paymentReference,
      });
    try {
      expect((await previewOrder()).status).toBe('review');
      orders.mockResolvedValue([sale]);
      const edited = await previewOrder();
      expect(edited.status).toBe('posted');
      expect(edited.issues).toContainEqual(
        expect.stringMatching(/linked invoice or payment/i),
      );
    } finally {
      await db('payment_receives')
        .where({ id: posted.paymentId })
        .update({ referenceNo: paymentReference });
    }
    expect(await db('sales_invoices').where({ customerId })).toHaveLength(1);
    expect(await db('payment_receives').where({ customerId })).toHaveLength(1);

    // Bring in a taxable credit by webhook, then the remaining balance through the scheduler.
    const partial: WooRefund = {
      id: randomInt(100000000, 1000000000),
      parent_id: sale.id,
      date_created_gmt: sale.date_paid_gmt,
      amount: '22.00',
      refunded_payment: true,
      line_items: [
        {
          ...sale.line_items[0],
          id: 99,
          quantity: -1,
          total: '-20',
          total_tax: '-2',
          taxes: [{ id: 7, total: '-2' }],
        },
      ],
    };
    const details = jest
      .spyOn(client, 'refundsById')
      .mockResolvedValue([partial]);
    const partialSale = {
      ...sale,
      refunds: [{ id: partial.id, total: '-22' }],
    };
    reread.mockResolvedValue(partialSale);
    const change = { orderId: String(sale.id), marker: 'c'.repeat(64) };
    if (currency === 'LYD' && !cashOnDelivery) {
      // The provider can confirm payment after the manual credit was already synced.
      details.mockResolvedValueOnce([{ ...partial, refunded_payment: false }]);
      await runSync(change);
      const [open] = (await state()).records[0].refunds;
      expect(open.creditNoteId).toEqual(expect.any(Number));
      expect(open.refundPaymentId).toBeUndefined();
      await runSync(change);
      expect((await state()).records[0].refunds[0]).toMatchObject({
        creditNoteId: open.creditNoteId,
        refundPaymentId: expect.any(Number),
      });
    }
    if (!currency && !cashOnDelivery) {
      // A failed refund payment must roll back its credit without losing the synced refund.
      const failedPayment = jest
        .spyOn(
          CreateRefundCreditNoteService.prototype,
          'createCreditNoteRefund',
        )
        .mockRejectedValueOnce(new ConflictException('Return failed.'));
      await runSync(change);
      expect(failedPayment).toHaveBeenCalledTimes(1);
      failedPayment.mockRestore();
      const pending = (await state()).records[0];
      expect(pending.issues).toContainEqual(expect.stringMatching(/pending/i));
      expect(await db('credit_notes').where({ customerId })).toHaveLength(0);
      expect(
        await db('sales_channel_refunds').where({ recordId: record.id }),
      ).toHaveLength(0);
      await post(path, {
        action: 'syncRefunds',
        revision: pending.revision,
        confirmed: true,
      }).expect(200);
    }
    await runSync(change);
    const afterPartial = (await state()).records[0];
    expect(afterPartial.issues).toEqual([]);
    expect(afterPartial.refunds).toEqual([
      expect.objectContaining({
        id: String(partial.id),
        amount: 22,
        creditNoteId: expect.any(Number),
        refundPaymentId: expect.any(Number),
      }),
    ]);
    await runSync(change);
    expect((await state()).records[0].refunds).toEqual(afterPartial.refunds);
    const outstanding = sale.currency === 'LYD' ? '88.011' : '88';
    const rest = {
      ...partial,
      id: partial.id + 1,
      amount: outstanding,
      line_items: [],
    };
    const fullyRefunded = {
      ...sale,
      status: 'refunded',
      refunds: [
        ...partialSale.refunds,
        { id: rest.id, total: '-' + outstanding },
      ],
    };
    orders.mockResolvedValue([fullyRefunded]);
    refunds.mockResolvedValue([rest]);
    await db('sales_channels')
      .where({ id: channelId })
      .update({ syncCursor: Math.floor(Date.now() / 1000) - 900 });
    await runSync();
    const completed = (await state()).records[0];
    expect(completed.issues).toEqual([]);
    expect(completed.refundTotal).toBe(total);
    expect(completed.refunds).toHaveLength(2);
    expect(completed.refunds[0]).toEqual(afterPartial.refunds[0]);
    expect((await previewOrder()).refunds).toEqual(completed.refunds);
    // A provider edit cannot silently erase a credit or restore the original balance.
    orders.mockResolvedValueOnce([sale]);
    refunds.mockResolvedValueOnce([]);
    expect((await previewOrder()).issues).toContainEqual(
      expect.stringMatching(/disappeared/i),
    );
    expect((await previewOrder()).refunds).toEqual(completed.refunds);
    for (const refund of completed.refunds) {
      const credit = await db('credit_notes')
        .where({ id: refund.creditNoteId })
        .first();
      expect(credit).toMatchObject({
        customerId,
        amount: refund.amount,
        refundedAmount: refund.amount,
      });
      const returned = await db('refund_credit_note_transactions')
        .where({ id: refund.refundPaymentId })
        .first();
      expect(returned).toMatchObject({
        creditNoteId: credit.id,
        fromAccountId: depositAccountId,
        amount: refund.amount,
      });
      for (const [type, id, basis] of [
        ['CreditNote', credit.id, 'accrual'],
        ['RefundCreditNote', returned.id, 'cash'],
        ['RefundCreditNote', returned.id, 'accrual'],
      ] as const) {
        const legs = await fetchLegs(type, id, basis);
        expect(sumCredits(legs)).toBeCloseTo(refund.amount, 3);
        expect(sumDebits(legs)).toBeCloseTo(refund.amount, 3);
      }
    }
    expect(
      await db('sales_channel_refunds').where({ recordId: record.id }),
    ).toHaveLength(2);
    expect(await db('credit_notes').where({ customerId })).toHaveLength(2);
    expect(await db('sales_invoices').where({ customerId })).toHaveLength(1);
    expect(await db('payment_receives').where({ customerId })).toHaveLength(1);

    if (cashOnDelivery) {
      // A manual refund records the credit with the original sale, pending actual cash confirmation.
      const id = sale.id + 2;
      const manual = {
        ...partial,
        id: partial.id + 2,
        parent_id: id,
        amount: '432',
        refunded_payment: false,
        line_items: [],
      };
      const cashSale = {
        ...sale,
        id,
        number: String(id),
        refunds: [{ id: manual.id, total: '-432' }],
        total: '1000',
        total_tax: '0',
        discount_total: '0',
        shipping_total: '0',
        shipping_tax: '0',
        shipping_lines: [],
        coupon_lines: [],
        tax_lines: [],
        line_items: [
          {
            ...sale.line_items[0],
            quantity: 1,
            total: '1000',
            subtotal: '1000',
            subtotal_tax: '0',
            total_tax: '0',
            taxes: [],
          },
        ],
      };
      orders.mockResolvedValue([cashSale]);
      reread.mockResolvedValue(cashSale);
      refunds.mockResolvedValue([manual]);
      details.mockResolvedValue([manual]);
      const ready = await previewOrder();
      expect(ready.issues).toEqual([]);
      const action = route + '/records/' + ready.id + '/action';
      await post(action, {
        action: 'post',
        confirmed: true,
        revision: ready.revision,
      }).expect(200);
      const credited = (await state()).records[0];
      const creditId = credited.refunds[0].creditNoteId;
      expect(creditId).toEqual(expect.any(Number));
      expect(credited.refunds[0].refundPaymentId).toBeUndefined();
      const confirmation = {
        action: 'confirmRefund',
        confirmed: true,
        revision: credited.revision,
        refund_id: String(manual.id),
        refund_date: credited.refunds[0].date,
      };
      await post(action, { ...confirmation, confirmed: false }).expect(400);
      await post(action, { ...confirmation, refund_date: '2000-01-01' }).expect(
        409,
      );
      await post(action, confirmation).expect(200);
      await post(action, confirmation).expect(200);
      const settled = (await previewOrder()).refunds[0];
      expect(settled).toMatchObject({
        creditNoteId: creditId,
        refundPaymentId: expect.any(Number),
      });
      expect(
        await db('refund_credit_note_transactions').where({
          creditNoteId: creditId,
        }),
      ).toHaveLength(1);
    }
  } finally {
    await disconnectTestStore();
  }
}

it(
  'posts a discounted order with taxable shipping once and rejects stale or duplicate payments',
  approveSale,
);

it.each(['LYD', 'JPY'])(
  'preserves %s precision across preview, invoice, payment, ledgers and refunds',
  /** Retains the default WooPayments flow for both currency fixtures. */
  (currency) => approveSale(currency),
);

/** Exercises a paid Woo order without a processor reference, depositing into cash. */
async function approveCollectedCash() {
  await approveSale('LYD', true);
}
it(
  'posts a confirmed cash delivery once using a stable order reference',
  approveCollectedCash,
);
