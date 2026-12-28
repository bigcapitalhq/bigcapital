import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { Ability } from '@casl/ability';
import { RedisService } from '@liaoliaots/nestjs-redis';
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
} from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import axios from 'axios';
import * as moment from 'moment-timezone';
import { knex, type Knex } from 'knex';
import { up as createChannels } from '@/database/tenant/migrations/20261219120000_create_sales_channels';
import { up as addCursor } from '@/database/tenant/migrations/20261224143000_add_sales_channel_sync_cursor';
import {
  up as addStores,
  down as restoreSingleStore,
} from '@/database/tenant/migrations/20261224190000_allow_multiple_sales_channels';
import { wooCommerceProvider } from '@/modules/EE/SalesChannels/WooCommerce/WooCommerceRules';
import { channelProviderId } from '@/modules/SalesChannels/ChannelIdentifiers';
import { storeUrlHash } from '@/modules/SalesChannels/storeUrlHash';
import type { PartialModelObject } from 'objection';
import { AccountsSettingsService } from '@/modules/Accounts/AccountsSettings.service';
import { Account } from '@/modules/Accounts/models/Account.model';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { Customer } from '@/modules/Customers/models/Customer';
import { Item } from '@/modules/Items/models/Item';
import { SalesChannelCustomer } from '@/modules/SalesChannels/models/SalesChannelCustomer';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { isMissingChannelSchema } from '@/modules/SalesChannels/utils/isMissingChannelSchema';
import { SalesChannelStock } from '@/modules/SalesChannels/models/SalesChannelStock';
import { SalesChannelProduct } from '@/modules/SalesChannels/models/SalesChannelProduct';
import { SalesChannelRecord } from '@/modules/SalesChannels/models/SalesChannelRecord';
import { SalesChannelRefund } from '@/modules/SalesChannels/models/SalesChannelRefund';
import { DeleteSaleInvoice } from '@/modules/SaleInvoices/commands/DeleteSaleInvoice.service';
import { SaleInvoice } from '@/modules/SaleInvoices/models/SaleInvoice';
import { TaxRateTransaction } from '@/modules/TaxRates/models/TaxRateTransaction.model';
import { PaymentReceived } from '@/modules/PaymentReceived/models/PaymentReceived';
import { PaymentReceivedEntry } from '@/modules/PaymentReceived/models/PaymentReceivedEntry';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { CreditNote } from '@/modules/CreditNotes/models/CreditNote';
import { RefundCreditNote } from '@/modules/CreditNoteRefunds/models/RefundCreditNote';
import { DelayedError, type Job } from 'bullmq';
import request = require('supertest');
import { snakeToCamel } from '@/common/interceptors/serialize.interceptor';
import { CreatePaymentReceivedService } from '@/modules/PaymentReceived/commands/CreatePaymentReceived.serivce';
import { CreateRefundCreditNoteService } from '@/modules/CreditNoteRefunds/commands/CreateRefundCreditNote.service';
import { WooCommerceAuthorizationService } from '@/modules/EE/SalesChannels/WooCommerce/services/WooCommerceAuthorization.service';
import { ChannelStockService } from '@/modules/EE/SalesChannels/shared/stock/ChannelStock.service';
import type { ChannelStockPublisher } from '@/modules/SalesChannels/ChannelStockProvider';
import { testConnector } from './_utils/testConnector';
import { WooCommerceAutoPostProcessor } from '@/modules/EE/SalesChannels/WooCommerce/processors/WooCommerceAutoPost.processor';
import {
  FIND_READY_JOB,
  POST_ORDER_JOB,
  WooCommerceAutoPostQueue,
  type WooCommerceAutoPostJob,
} from '@/modules/EE/SalesChannels/WooCommerce/queues/WooCommerceAutoPostQueue.service';
import { WooCommerceSyncProcessor } from '@/modules/EE/SalesChannels/WooCommerce/processors/WooCommerceSync.processor';
import {
  DISPATCH_JOB,
  STOCK_JOB,
  SYNC_JOB,
  WooCommerceSyncQueue,
  type WooCommerceSyncChange,
  type WooCommerceSyncJob,
} from '@/modules/EE/SalesChannels/WooCommerce/queues/WooCommerceSyncQueue.service';
import {
  WooCommerceClient,
  WooCommerceScanLimit,
} from '@/modules/EE/SalesChannels/WooCommerce/client/WooCommerce.client';
import { InventoryComputeCostService } from '@/modules/InventoryCost/commands/InventoryComputeCost.service';
import { InventoryTransaction } from '@/modules/InventoryCost/models/InventoryTransaction';
import type { ChannelAutoPostSelection } from '@/modules/SalesChannels/ChannelConnector';
import type {
  ChannelRecordDto,
  SalesChannelDto,
  SalesChannelRecordsDto,
} from '@/modules/SalesChannels/SalesChannel.dto';
import type {
  WooOrder,
  WooProduct,
  WooRefund,
} from '@/modules/EE/SalesChannels/WooCommerce/types/WooCommerce.types';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { app, authenticatedUserId, orgainzationId } from './init-app-test';
import {
  authHeaders,
  createCustomer,
  createTaxRate,
  fetchLegs,
  getBaseCurrency,
  sumCredits,
  sumDebits,
} from './_utils/gl';
import {
  createBankAccount,
  expectLocked,
  getTenantDb,
  post,
  reconcileEntry,
  undoReconciliation,
} from './_utils/reconciliation';

/** Exercise the licensed connector workflow while retaining the real permissions and feature guards. */
beforeEach(function enableConnectorLicense() {
  jest
    .spyOn(app.get(EnterpriseLicenseService), 'hasAccess')
    .mockReturnValue(true);
  jest
    .spyOn(app.get(WooCommerceSyncQueue), 'enqueueStore')
    .mockResolvedValue(undefined);
  jest
    .spyOn(app.get(WooCommerceSyncQueue), 'enqueueStock')
    .mockResolvedValue(undefined);
  jest
    .spyOn(app.get(WooCommerceAutoPostQueue), 'enqueueCheck')
    .mockResolvedValue(undefined);
  jest
    .spyOn(app.get(WooCommerceAutoPostQueue), 'enqueueOrders')
    .mockResolvedValue(undefined);
});

/**
 * Runs the tenant job on demand so no test relies on the wall clock or a shared worker.
 */
async function runSync(
  change?: WooCommerceSyncChange,
  name = SYNC_JOB,
  channelId?: number,
) {
  if (name !== DISPATCH_JOB && !channelId)
    channelId = (
      await SalesChannel.query(await getTenantDb())
        .select('id')
        .findOne({ storeUrl })
    ).id;
  const processor = await app.resolve(WooCommerceSyncProcessor);
  const job: Partial<Job<WooCommerceSyncJob>> = {
    name,
    data: { organizationId: orgainzationId, channelId, change },
    attemptsMade: 0,
    opts: { attempts: 3 },
    /**
     * Let the test run the next batch without scheduling a real Redis job.
     */
    moveToDelayed: () => Promise.resolve(),
  };
  return processor.process(job as Job<WooCommerceSyncJob>);
}

/**
 * Run a captured job in the posting worker's own tenant and user context.
 */
async function runAutoPost(name: string, data: WooCommerceAutoPostJob) {
  const processor = await app.resolve(WooCommerceAutoPostProcessor);
  const job: Partial<Job<WooCommerceAutoPostJob>> = {
    name,
    data,
    attemptsMade: 0,
    opts: { attempts: 3 },
  };
  return processor.process(job as Job<WooCommerceAutoPostJob>);
}

const route = '/sales-channels/woocommerce';
const recordsRoute = route + '/records';
const bulkAction = recordsRoute + '/bulk-action';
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

/**
 * Simulates WooCommerce calling back synchronously on each webhook creation.
 */
function mockWebhooks() {
  const client = app.get(WooCommerceClient);
  let nextId = 20;
  const create = jest.spyOn(client, 'createWebhook').mockImplementation(
    /**
     * Deliver the initial form ping through the public API before returning an ID.
     */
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

/**
 * Restores the process environment even if application startup or the fixture fails.
 */
function restoreFixture() {
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

/**
 * Starts each Jest retry with a clean WooCommerce client.
 */
function restoreClient() {
  jest.restoreAllMocks();
}
afterEach(restoreClient);
afterAll(restoreFixture);

/**
 * Exercise the real driver and ORM errors without changing the tenant schema.
 */
async function pendingChannelMigration() {
  class UnmigratedChannel extends SalesChannel {
    /**
     * Simulate a workspace that does not have the channel table yet.
     */
    static get tableName() {
      return 'unmigrated_sales_channels';
    }
  }
  const db = await getTenantDb();
  const missingTable = await UnmigratedChannel.query(db)
    .first()
    .catch(
      /**
       * Retain the wrapped MariaDB error for the same checks made by invoice reads.
       */
      (error: unknown) => error,
    );
  expect(isMissingChannelSchema(missingTable)).toBe(true);

  const missingColumn = await SalesChannel.query(db)
    .select('stockSyncVersion', 'unmigrated.syncCursor')
    .first()
    .catch(
      /**
       * The selected stock column appears in the SQL but is not the missing field.
       */
      (error: unknown) => error,
    );
  expect(isMissingChannelSchema(missingColumn, 'syncCursor')).toBe(true);
  expect(isMissingChannelSchema(missingColumn, 'stockSyncVersion')).toBe(false);
  expect(isMissingChannelSchema(missingColumn)).toBe(false);
}
it(
  'distinguishes a pending sales channel migration from other query errors',
  pendingChannelMigration,
);

/**
 * Overrides only the metadata returned to this test without changing the organization.
 */
function useBaseCurrency(currency: string) {
  const getTenant = TenancyContext.prototype.getTenant;
  jest.spyOn(TenancyContext.prototype, 'getTenant').mockImplementation(
    /**
     * Keep the normal request-scoped tenant lookup and its Objection query builder.
     */
    function (this: TenancyContext, withMetadata) {
      return getTenant.call(this, withMetadata).runAfter(
        /**
         * Set the base currency on this query's in-memory metadata.
         */
        (tenant) => {
          if (tenant?.metadata) tenant.metadata.baseCurrency = currency;
          return tenant;
        },
      );
    },
  );
}

/**
 * Builds a paid order with a coupon, two units of merchandise and taxable shipping.
 */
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

/**
 * Reads only connector settings and status through the public API.
 */
async function state(channelId?: number): Promise<SalesChannelDto> {
  const response = await request(app.getHttpServer())
    .get(route)
    .query(channelId ? { channel_id: channelId } : {})
    .set(authHeaders())
    .expect(200);
  expect(response.body).not.toHaveProperty('records');
  return snakeToCamel(response.body);
}

/** Requests order data independently of the connector settings. */
function getRecords(query: object = {}) {
  return request(app.getHttpServer())
    .get(recordsRoute)
    .query(query)
    .set(authHeaders());
}

/** Reads a page through the public API and normalizes the response keys. */
async function recordPage(query: object = {}): Promise<SalesChannelRecordsDto> {
  const response = await getRecords(query).expect(200);
  expect(response.body).not.toHaveProperty('status');
  expect(response.body).not.toHaveProperty('mappings');
  return snakeToCamel(response.body);
}

/** Loads a small register and checks that all expected orders fit on the first page. */
async function channelRecords(channelId?: number): Promise<ChannelRecordDto[]> {
  const { data, pagination } = await recordPage(
    channelId ? { channel_id: channelId } : {},
  );
  expect(data).toHaveLength(pagination.total);
  return data;
}

/** Verifies a command returns only the connector and reads its updated orders separately. */
function recordsAfter({ body }: request.Response) {
  expect(body).not.toHaveProperty('records');
  expect(body.id).toEqual(expect.any(Number));
  return channelRecords(body.id);
}

/**
 * Removes only this fixture's credentials while preserving the store's order history.
 */
async function disconnectTestStore() {
  const current = await state();
  if (current.storeUrl === storeUrl && current.status !== 'disconnected') {
    await post(route + '/status', {
      version: current.version,
      status: 'disconnected',
    }).expect(200);
  }
}

/**
 * Verifies the native approval link and prepares separate store and browser requests.
 */
async function beginAuthorization(
  version: number,
  urlString = storeUrl,
  channelId?: number,
) {
  const response = await post(authorize, {
    store_url: urlString,
    name: 'Native WooCommerce',
    version,
    channel_id: channelId,
  }).expect(200);
  const { authorization_url, flow_id, verifier } = response.body;
  expect(flow_id).toMatch(/^[a-f0-9]{64}$/);
  expect(verifier).toMatch(/^[a-f0-9]{64}$/);
  expect(authorization_url).not.toContain(verifier);
  const url = new URL(authorization_url);
  expect(url.origin).toBe(urlString);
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

/**
 * Simulates WooCommerce sending keys without a session or organization header.
 */
function deliverKeys(body: object) {
  return request(app.getHttpServer())
    .post(authorize + '/callback')
    .send(body);
}

/**
 * Connect two stores concurrently without duplicating the workspace's default accounting records.
 */
async function defaultMappings() {
  mockWebhooks();
  jest.spyOn(app.get(WooCommerceClient), 'probe').mockResolvedValue(undefined);
  jest
    .spyOn(AccountsSettingsService.prototype, 'getAccountsSettings')
    .mockResolvedValue({ accountCodeRequired: true, accountCodeUnique: true });
  const db = await getTenantDb();
  const currencyCode = await getBaseCurrency();
  const urls = [
    'https://' + randomUUID() + '.example.test',
    'https://' + randomUUID() + '.example.test',
  ];
  const names = [
    'WooCommerce Sales Income',
    'WooCommerce Shipping Income',
    'WooCommerce Fee Income',
  ];
  const existing = await Account.query(db)
    .select('id', 'code')
    .whereIn('name', names);
  const approvals = [];
  for (const url of urls) {
    const grant = await beginAuthorization(0, url);
    await deliverKeys(grant.callback).expect(200);
    approvals.push(grant.approval);
  }
  try {
    const results = await Promise.all([
      post(finish, approvals[0]),
      post(finish, approvals[1]),
    ]);
    const customers = await Customer.query(db).select('id').where({
      displayName: 'WooCommerce Customers',
      currencyCode,
      active: true,
    });
    expect(customers).toHaveLength(1);
    const accounts = await Account.query(db)
      .select('id', 'name', 'code')
      .where({ currencyCode, active: true, accountType: 'income' })
      .whereIn('name', names);
    expect(accounts).toHaveLength(3);
    const ids = new Map<string, number>();
    for (const account of accounts) {
      const prior = existing.find(
        /**
         * Preserve any code the workspace already assigned to this account.
         */
        (row) => row.id === account.id,
      );
      expect(account.code).toBe(prior?.code ?? null);
      ids.set(account.name, account.id);
    }
    expect(ids.size).toBe(3);
    for (const result of results) {
      expect(result.status).toBe(200);
      const channel = snakeToCamel<SalesChannelDto>(result.body);
      expect(channel.mappings).toEqual({
        version: 1,
        customerId: customers[0].id,
        salesAccountId: ids.get(names[0]),
        shippingAccountId: ids.get(names[1]),
        feeAccountId: ids.get(names[2]),
        gateways: [],
        taxes: [],
        confirmNonInventory: false,
      });
      expect((await state(channel.id)).mappings).toEqual(channel.mappings);
    }
  } finally {
    await SalesChannel.query(db).whereIn('storeUrl', urls).delete();
  }
}
it(
  'creates and assigns shared WooCommerce defaults on approval',
  defaultMappings,
);

/**
 * Requires both a valid store callback and the authenticated browser's one-time verifier.
 */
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

    // A concurrent settings change after preflight must roll back the new installation.
    const db = await getTenantDb();
    const { id, version } = connected.body;
    const original = await SalesChannel.query(db).findById(id);
    const rotation = await beginAuthorization(version, storeUrl, id);
    await deliverKeys(rotation.callback).expect(200);
    probe.mockImplementationOnce(
      /** Simulate another administrator pausing the store while the remote check runs. */
      async () => {
        await post(route + '/status', {
          channel_id: id,
          version,
          status: 'paused',
        }).expect(200);
      },
    );
    const enqueue = jest.mocked(app.get(WooCommerceSyncQueue).enqueueStore);
    enqueue.mockClear();
    await post(finish, rotation.approval).expect(409);
    const unchanged = await SalesChannel.query(db).findById(id);
    expect(unchanged).toMatchObject({
      status: 'paused',
      version: version + 1,
      credentials: original.credentials,
      webhookRoute: original.webhookRoute,
      mappings: original.mappings,
    });
    expect(enqueue).not.toHaveBeenCalled();
    const replacementUrl = create.mock.calls[2][3];
    expect(replacementUrl).not.toBe(url);
    expect(remove).toHaveBeenCalledTimes(2);
    for (const call of remove.mock.calls) expect(call[3]).toBe(replacementUrl);
    // Disconnect must still retire the two original subscriptions separately.
    remove.mockClear();
  } finally {
    await disconnectTestStore();
  }
  expect(remove).toHaveBeenCalledTimes(2);
  for (const call of remove.mock.calls)
    expect(call[3]).toBe(create.mock.calls[0][3]);
  expect((await state()).webhooksEnabled).toBe(false);
}
it(
  'connects only once after the store callback and authenticated browser confirmation',
  authorizeStore,
);

/**
 * Verifies raw signatures, tenant isolation, idempotence and notification lifetime.
 */
async function orderNotifications() {
  const { create, remove } = mockWebhooks();
  const client = app.get(WooCommerceClient);
  const enqueue = jest.mocked(app.get(WooCommerceSyncQueue).enqueueStore);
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

  /**
   * Signs the exact wire bytes and supplies an unrelated tenant header to exercise routing.
   */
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
    expect(enqueue).toHaveBeenCalledWith(orgainzationId, connected.id);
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
    const change = enqueue.mock.calls[0][2];
    expect(change).toEqual({
      orderId: '91',
      marker: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(enqueue).toHaveBeenCalledWith(orgainzationId, connected.id, change);
    const order = { ...paidOrder('USD', date), id: 91, number: '91' };
    const fetchOrder = jest.spyOn(client, 'order').mockResolvedValue(order);
    await runSync(change);
    const updated = await channelRecords();
    expect((await state()).ordersChanged).toBe(false);
    expect(updated).toContainEqual(
      expect.objectContaining({ number: '91', total: 110 }),
    );
    expect(fetchOrder).toHaveBeenCalledWith(
      storeUrl,
      expect.anything(),
      '91',
      false,
    );
    await runSync(change);
    expect(await channelRecords()).toEqual(updated);
    expect(orders).not.toHaveBeenCalled();
    orders.mockImplementationOnce(
      /**
       * An event received during a scan still needs a later refresh.
       */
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

/**
 * Proves a store without reachable webhooks still reads orders and late refunds without posting.
 */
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
  /**
   * Reads the persisted polling boundary independently of the last preview time.
   */
  async function cursor() {
    const row = await SalesChannel.query(db)
      .select('syncCursor')
      .findOne(binding);
    return row.syncCursor;
  }
  try {
    expect(connection.body).toMatchObject({
      status: 'connected',
      webhooks_enabled: false,
    });
    expect(remove).toHaveBeenCalledTimes(1);
    expect(app.get(WooCommerceSyncQueue).enqueueStore).toHaveBeenCalledWith(
      orgainzationId,
      connection.body.id,
    );
    // A store connected before the date preference keeps its original 24-hour first scan.
    await SalesChannel.query(db).where(binding).patch({
      syncCursor: null,
      transactionStartDate: null,
    });
    orders.mockResolvedValueOnce([original]);
    await post(route + '/preview', { from_date: date, to_date: date }).expect(
      200,
    );
    expect(await cursor()).toBeNull();
    const [record] = await channelRecords();
    await post(route + '/records/' + record.id + '/action', {
      action: 'exclude',
      revision: record.revision,
    }).expect(200);
    const [excluded] = await channelRecords();
    orders.mockClear();
    refunds.mockClear();
    orders.mockResolvedValueOnce([incoming]);
    await runSync();
    expect(orders).toHaveBeenCalledTimes(1);
    expect(refunds).toHaveBeenCalledTimes(1);
    const [, , from, to] = orders.mock.calls[0];
    expect(to.getTime() - from.getTime()).toBe(86400000);
    expect(await cursor()).toBe(to.getTime() / 1000);
    const after = await channelRecords();
    expect((await state()).lastSyncAt).toBeTruthy();
    expect(after).toHaveLength(2);
    expect(after).toContainEqual(excluded);
    expect(after[0].orderId).toBe(String(incoming.id));
    expect(after[0].issues.join(' ')).not.toContain(
      'outside the selected date range',
    );
    expect(after[0].invoiceId).toBeUndefined();
    expect(after[0].paymentId).toBeUndefined();

    const position = Math.floor(Date.now() / 1000) - 900;
    await SalesChannel.query(db).where(binding).patch({ syncCursor: position });
    refunds.mockRejectedValueOnce(new Error('Store unavailable'));
    await expect(runSync()).rejects.toThrow('WooCommerce order sync failed.');
    expect(await cursor()).toBe(position);
    expect(await channelRecords()).toEqual(after);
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
      false,
    );
    const completed = await channelRecords();
    expect(completed).toContainEqual(
      expect.objectContaining({
        id: excluded.id,
        status: 'excluded',
        refundTotal: 12,
      }),
    );
    expect(completed).toContainEqual(after[0]);
    await SalesChannel.query(db).where(binding).patch({ syncCursor: position });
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
    expect(await channelRecords()).toEqual(completed);

    const paused = await post(route + '/status', {
      version: (await state()).version,
      status: 'paused',
    }).expect(200);
    await SalesChannel.query(db).where(binding).patch({ syncCursor: position });
    orders.mockClear();
    await runSync();
    expect(orders).not.toHaveBeenCalled();
    expect(await cursor()).toBe(position);
    const enqueue = jest.mocked(app.get(WooCommerceSyncQueue).enqueueStore);
    enqueue.mockClear();
    await post(route + '/status', {
      version: paused.body.version,
      status: 'connected',
    }).expect(200);
    expect(enqueue).toHaveBeenCalledWith(orgainzationId, connection.body.id);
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

/**
 * Limit each bulk decision to the local order and revision the user reviewed.
 */
function selectedOrder({ id, revision }: ChannelRecordDto) {
  return { id, revision };
}

/** Checks page boundaries and whole-register ordering before any decisions are applied. */
async function checkOrderPages(
  channelId: number,
  original: ChannelRecordDto[],
) {
  const first = await getRecords({ page_size: 2 }).expect(200);
  expect(first.body.pagination).toEqual({ page: 1, page_size: 2, total: 3 });
  expect(first.body.data[0].order_id).toBe(original[0].orderId);
  expect(snakeToCamel(first.body.data)).toEqual(original.slice(0, 2));
  const last = await recordPage({ page: 2, page_size: 2 });
  expect(last.pagination).toEqual({ page: 2, pageSize: 2, total: 3 });
  expect(last.data).toEqual(original.slice(2));
  const beyond = await recordPage({ page: 3, page_size: 2 });
  expect(beyond.pagination.total).toBe(3);
  expect(beyond.data).toEqual([]);
  const sorted = await recordPage({
    sort_by: 'number',
    sort_order: 'asc',
    page_size: 1,
  });
  expect(sorted.data).toEqual([original[2]]);
  const searched = await recordPage({ search: original[2].transactionId });
  expect(searched.pagination.total).toBe(1);
  expect(searched.data).toEqual([original[2]]);
  for (const search of ['Cash on delivery', 'الدفع عند الاستلام']) {
    expect((await recordPage({ search })).data).toEqual([original[2]]);
  }
  expect((await recordPage({ search: 'WooPayments' })).data).toEqual(
    original.slice(0, 2),
  );
  const options = await request(app.getHttpServer())
    .get(route + '/mapping-options')
    .query({ channel_id: channelId })
    .set(authHeaders())
    .expect(200);
  expect(options.body.methods.sort()).toEqual(['cod', 'woocommerce_payments']);
  expect(options.body.rate_ids.sort()).toEqual(['7', '9']);
  for (const invalid of [
    { page: 0 },
    { page: 1.5 },
    { page_size: 0 },
    { page_size: 101 },
    { sort_by: 'snapshot' },
    { sort_order: 'invalid' },
    { status: 'invalid' },
    { selectable_only: 'invalid' },
  ])
    await getRecords(invalid).expect(400);
}

/**
 * Exercise reversible bulk decisions without posting or contacting the store again.
 */
async function bulkOrderDecisions() {
  const initial = await state();
  if (initial.storeUrl) expect(initial.storeUrl).toBe(storeUrl);
  const date = new Date().toISOString().slice(0, 10);
  const orders = ['101', '102', '103'].map(
    /** Keep the order numbers in the opposite order to the default newest-first view. */
    (number) => ({ ...paidOrder('USD', date), number }),
  );
  // Only the last page exposes this gateway and tax rate to the mappings dialog.
  orders[0].payment_method = 'cod';
  orders[0].line_items[0].taxes[0].id = 9;
  orders[0].shipping_lines[0].taxes[0].id = 9;
  orders[0].tax_lines[0].rate_id = 9;
  mockWebhooks();
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  jest.spyOn(client, 'orders').mockResolvedValue(orders);
  jest.spyOn(client, 'refunds').mockResolvedValue([]);
  const lookup = jest.spyOn(client, 'order').mockResolvedValue(orders[0]);
  const { callback, approval } = await beginAuthorization(initial.version);
  await deliverKeys(callback).expect(200);
  await post(finish, approval).expect(200);
  try {
    const preview = await post(route + '/preview', {
      from_date: date,
      to_date: date,
    }).expect(200);
    const original = await recordsAfter(preview);
    expect(original).toHaveLength(3);
    await checkOrderPages(preview.body.id, original);
    const records = original.slice(0, 2).map(selectedOrder);
    await post(bulkAction, { action: 'post', records }).expect(400);
    await post(bulkAction, { action: 'undo', records }).expect(400);
    await post(bulkAction, { action: 'exclude', records: [] }).expect(400);
    await post(bulkAction, {
      action: 'exclude',
      records: [records[0], records[0]],
    }).expect(400);
    await post(bulkAction, {
      action: 'exclude',
      records: Array.from(
        { length: 101 },
        /**
         * Distinct IDs isolate the batch size limit from duplicate validation.
         */
        (_, index) => ({ id: index + 1, revision: records[0].revision }),
      ),
    }).expect(400);

    const excluded = await post(bulkAction, {
      action: 'exclude',
      records,
    }).expect(200);
    const result = await recordsAfter(excluded);
    expect(result).toMatchObject([
      { id: records[0].id, status: 'excluded' },
      { id: records[1].id, status: 'excluded' },
      original[2],
    ]);
    const filtered = await recordPage({
      status: 'excluded',
      page_size: 1,
      page: 2,
    });
    expect(filtered.pagination.total).toBe(2);
    expect(filtered.data).toEqual([result[1]]);
    const [first, second, untouched] = result.map(selectedOrder);
    // A stale decision or an ineligible order must leave the entire selection untouched.
    for (const invalid of [records[1], untouched]) {
      await post(bulkAction, {
        action: 'restore',
        records: [first, invalid],
      }).expect(409);
      expect(await channelRecords()).toEqual(result);
    }
    const restored = await post(bulkAction, {
      action: 'restore',
      records: [first, second],
    }).expect(200);
    const restoredOrders = await recordsAfter(restored);
    expect(restoredOrders).toHaveLength(original.length);
    for (const [index, order] of original.entries()) {
      const revision = restoredOrders[index].revision;
      expect(restoredOrders[index]).toEqual({ ...order, revision });
      if (index < records.length) expect(revision).not.toBe(order.revision);
      else expect(revision).toBe(order.revision);
    }
    // A delayed request from the previous cycle cannot override the new review.
    await post(bulkAction, { action: 'exclude', records }).expect(409);
    expect(lookup).not.toHaveBeenCalled();
  } finally {
    await disconnectTestStore();
  }
}
it(
  'pages, filters and sorts orders, then excludes and restores only reviewed revisions atomically',
  bulkOrderDecisions,
);

/**
 * Verifies the same organization-local lower bound across manual, scheduled and webhook reads.
 */
async function transactionStartDate() {
  const zone = 'America/New_York';
  const getMetadata = TenancyContext.prototype.getTenantMetadata;
  jest.spyOn(TenancyContext.prototype, 'getTenantMetadata').mockImplementation(
    /**
     * Make the test independent of the fixture's timezone and the server's local clock.
     */
    async function (this: TenancyContext) {
      const metadata = await getMetadata.call(this);
      metadata.timezone = zone;
      return metadata;
    },
  );
  const start = moment.tz(zone).subtract(40, 'days').startOf('day');
  const day = start.format('YYYY-MM-DD');
  const later = start.clone().add(38, 'days').format('YYYY-MM-DD');
  const old = paidOrder('USD', day);
  old.date_paid_gmt = start.clone().subtract(1, 'second').toISOString();
  old.date_created_gmt = old.date_paid_gmt;
  const included = paidOrder('USD', day);
  included.date_created_gmt = old.date_created_gmt;
  included.date_paid_gmt = start.toISOString();
  const db = await getTenantDb();
  const binding = { provider: 'woocommerce' };
  const client = app.get(WooCommerceClient);
  const queue = app.get(WooCommerceSyncQueue);
  const enqueue = jest.mocked(queue.enqueueStore);
  mockWebhooks();
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  const orders = jest.spyOn(client, 'orders').mockResolvedValue([]);
  const refunds = jest.spyOn(client, 'refunds').mockResolvedValue([]);
  const lookup = jest.spyOn(client, 'order').mockResolvedValue(old);
  const initial = await state();
  const { callback, approval } = await beginAuthorization(initial.version);
  await deliverKeys(callback).expect(200);
  const connected = await post(finish, approval).expect(200);

  /**
   * Saves a date alongside a previously enabled stock preference.
   */
  function saveDate(version: number, date: unknown) {
    return request(app.getHttpServer())
      .put(route + '/preferences')
      .set(authHeaders())
      .send({
        version,
        stock_sync_enabled: true,
        transaction_start_date: date,
      });
  }

  /**
   * Reads the independent order and inventory checkpoints.
   */
  function progress() {
    return SalesChannel.query(db)
      .select('syncCursor', 'stockSyncVersion')
      .findOne(binding);
  }

  try {
    const version = connected.body.version;
    for (const invalid of [
      '2025-02-29',
      '2024-01-01T00:00:00Z',
      '2999-12-31',
      '1960-01-01',
      null,
    ])
      await saveDate(version, invalid).expect(400);
    const first = await saveDate(version, day).expect(200);
    expect(first.body.transaction_start_date).toBe(day);
    expect((await state()).transactionStartDate).toBe(day);
    const baseline = await progress();
    expect(baseline.syncCursor).toBeNull();
    expect(baseline.stockSyncVersion).toBe(version + 1);
    await saveDate(version, later).expect(409);
    enqueue.mockClear();
    orders
      .mockRejectedValueOnce(new WooCommerceScanLimit())
      .mockResolvedValueOnce([old, included]);
    const synced = await post(route + '/sync', {}).expect(200);
    expect(orders.mock.calls[0][2]).toEqual(start.toDate());
    expect(orders.mock.calls[0][3].getTime()).toBeGreaterThan(
      Date.now() - 60_000,
    );
    expect(refunds.mock.calls[0][2]).toEqual(start.toDate());
    const syncedOrders = await recordsAfter(synced);
    expect(syncedOrders).toContainEqual(
      expect.objectContaining({
        orderId: String(included.id),
        date: day,
      }),
    );
    expect(syncedOrders).not.toContainEqual(
      expect.objectContaining({ orderId: String(old.id) }),
    );
    expect(enqueue).toHaveBeenCalledWith(orgainzationId, connected.body.id);
    expect((await progress()).syncCursor).toBe(
      orders.mock.calls[1][3].getTime() / 1000,
    );
    await runSync();
    expect(orders.mock.calls[2][2].getTime()).toBe(
      orders.mock.calls[1][3].getTime() - 60_000,
    );
    const caughtUp = await progress();
    await saveDate(first.body.version, day).expect(200);
    expect(await progress()).toEqual(caughtUp);
    const paused = await post(route + '/status', {
      version: first.body.version,
      status: 'paused',
    }).expect(200);
    enqueue.mockClear();
    jest.mocked(queue.enqueueStock).mockClear();
    const changed = await saveDate(paused.body.version, later).expect(200);
    expect(await progress()).toEqual(baseline);
    expect(enqueue).not.toHaveBeenCalled();
    expect(queue.enqueueStock).not.toHaveBeenCalled();
    await post(route + '/sync', {}).expect(409);
    await post(route + '/status', {
      version: changed.body.version,
      status: 'connected',
    }).expect(200);
    const marker = 'a'.repeat(64);
    await SalesChannel.query(db)
      .where(binding)
      .patch({ pendingWebhook: marker });
    await runSync({ orderId: String(old.id), marker });
    expect((await state()).ordersChanged).toBe(false);
    expect(lookup).toHaveBeenCalledTimes(1);
    orders.mockResolvedValueOnce([old]);
    lookup.mockResolvedValueOnce(included);
    refunds.mockResolvedValueOnce([
      {
        id: 48,
        parent_id: included.id,
        amount: '15.00',
        date_created_gmt: new Date().toISOString(),
        refunded_payment: true,
        line_items: [],
      },
    ]);
    await runSync();
    expect(orders.mock.calls[3][2]).toEqual(moment.tz(later, zone).toDate());
    const refreshed = await channelRecords();
    expect(refreshed).not.toContainEqual(
      expect.objectContaining({ orderId: String(old.id) }),
    );
    expect(refreshed).toContainEqual(
      expect.objectContaining({
        orderId: String(included.id),
        refundTotal: 15,
      }),
    );
  } finally {
    await disconnectTestStore();
    await SalesChannel.query(db)
      .where(binding)
      .patch({
        transactionStartDate: initial.transactionStartDate ?? null,
        syncCursor: null,
      });
  }
}
it(
  'uses the saved start date for one-click sync, catch-up and webhooks',
  transactionStartDate,
);

/**
 * Tracks only eligible order products and reuses each store's matches across manual and webhook syncs.
 */
async function productTracking() {
  mockWebhooks();
  const db = await getTenantDb();
  const currency = await getBaseCurrency();
  const date = moment.utc().format('YYYY-MM-DD');
  const prefix = 'Track-' + randomBytes(6).toString('hex');
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  jest.spyOn(client, 'refunds').mockResolvedValue([]);

  /**
   * Keep each discounted sale balanced while varying the ordered product.
   */
  function sale(id: number, name: string, sku: string, variation = 0) {
    const order = paidOrder(currency, date);
    Object.assign(order.line_items[0], {
      product_id: id,
      variation_id: variation,
      name: prefix + name,
      sku: sku ? prefix + sku : '',
    });
    return order;
  }

  const product: WooProduct = {
    id: 13,
    name: prefix + ' Catalog name',
    sku: prefix + '-new',
    price: '62.50',
    description: 'Cotton and linen',
    short_description: '',
    parent_id: 0,
  };
  const catalog = jest.spyOn(client, 'productsById').mockImplementation(
    /**
     * The store only has catalog details for the new simple product.
     */
    async (_url, _keys, ids) =>
      new Map<number, WooProduct>(
        ids.includes(product.id) ? [[product.id, product]] : [],
      ),
  );
  const original = sale(product.id, ' Order name', '-new');
  const old = sale(14, ' Before start date', '-old');
  old.date_paid_gmt = old.date_created_gmt = '2000-01-01T12:00:00';
  const orders = jest
    .spyOn(client, 'orders')
    .mockResolvedValue([
      sale(11, ' Store name', '-existing'),
      sale(12, ' uncoded  ', ''),
      original,
      sale(product.id, ' Same product on another sale', '-new'),
      sale(0, ' Custom line', '-custom'),
      old,
    ]);
  const variation = sale(15, ' Shirt - Blue', '-blue', 16);
  jest.spyOn(client, 'order').mockResolvedValue(variation);
  const url = 'https://' + randomUUID() + '.example.test';
  const { callback, approval } = await beginAuthorization(0, url);
  await deliverKeys(callback).expect(200);
  const connected = await post(finish, approval).expect(200);
  const channelId = connected.body.id;
  const target = { channel_id: channelId };
  const items = Item.query(db).where('name', 'like', prefix + '%');
  const links = SalesChannelProduct.query(db).where({ channelId });

  /**
   * Change just product tracking on the isolated store.
   */
  function track(version: number, enabled: boolean) {
    return request(app.getHttpServer())
      .put(route + '/preferences')
      .set(authHeaders())
      .send({
        ...target,
        version,
        product_tracking_enabled: enabled,
        stock_sync_enabled: false,
      })
      .expect(200);
  }

  try {
    const local = {
      type: 'service',
      active: true,
      sellable: true,
      sellPrice: 19,
    };
    const coded = await Item.query(db).insert({
      ...local,
      name: prefix + ' Local name',
      code: prefix + '-existing',
    });
    const uncoded = await Item.query(db).insert({
      ...local,
      name: prefix + ' UNCODED',
      code: null,
    });
    expect(connected.body.product_tracking_enabled).toBe(false);
    const first = await post(route + '/sync', target).expect(200);
    expect(await recordsAfter(first)).toContainEqual(
      expect.objectContaining({ orderId: String(original.id) }),
    );
    expect(catalog).not.toHaveBeenCalled();
    expect(await items.clone()).toHaveLength(2);
    expect(await links.clone()).toHaveLength(0);

    const enabled = await track(first.body.version, true);
    expect(enabled.body.product_tracking_enabled).toBe(true);
    await post(route + '/sync', target).expect(200);
    const created = await Item.query(db).findOne({ code: product.sku });
    expect(created).toMatchObject({
      name: product.name,
      type: 'inventory',
      inventoryAccountId: expect.any(Number),
      costAccountId: expect.any(Number),
      sellDescription: product.description,
    });
    expect(created.sellable).toBeTruthy();
    expect(created.purchasable).toBeTruthy();
    expect(Number(created.quantityOnHand)).toBe(0);
    expect(Number(created.sellPrice)).toBe(62.5);
    expect(await items.clone()).toHaveLength(3);
    expect(
      await links.clone().select('productId', 'itemId').orderBy('productId'),
    ).toEqual([
      { productId: '11', itemId: coded.id },
      { productId: '12', itemId: uncoded.id },
      { productId: '13', itemId: created.id },
    ]);
    for (const item of [coded, uncoded]) {
      const saved = await Item.query(db).findById(item.id);
      expect(saved).toMatchObject({
        name: item.name,
        code: item.code,
        type: item.type,
      });
      expect(Number(saved.sellPrice)).toBe(19);
    }

    const change = { orderId: String(variation.id), marker: 'a'.repeat(64) };
    await runSync(change, SYNC_JOB, channelId);
    const blue = await Item.query(db).findOne({ code: prefix + '-blue' });
    const [line] = variation.line_items;
    expect(blue).toMatchObject({ name: line.name, type: 'inventory' });
    expect(Number(blue.sellPrice)).toBe(Number(line.subtotal) / line.quantity);
    expect(await links.clone().findOne({ productId: '16' })).toMatchObject({
      itemId: blue.id,
    });
    await Item.query(db)
      .findById(blue.id)
      .patch({ name: prefix + ' Renamed', code: null });
    await runSync(change, SYNC_JOB, channelId);
    expect(await items.clone()).toHaveLength(4);
    expect(await Item.query(db).findById(blue.id)).toMatchObject({
      name: prefix + ' Renamed',
      code: null,
    });

    // The tenant collation considers accented names equal even when the exact matcher does not.
    const collision = sale(20, ' Locál name', '');
    // A different SKU that shares a name must not take the first product's match.
    const other = sale(18, ' Catalog name', '-second');
    orders.mockResolvedValue([collision, other]);
    const synced = await post(route + '/sync', target).expect(200);
    expect(await recordsAfter(synced)).toContainEqual(
      expect.objectContaining({ orderId: String(collision.id) }),
    );
    expect(await links.clone().findOne({ productId: '20' })).toBeUndefined();
    const second = await Item.query(db).findOne({ code: prefix + '-second' });
    expect(second.name).toBe(product.name + ' (' + second.code + ')');
    expect(second.id).not.toBe(created.id);

    // Losing the original approver stops new items without blocking order sync.
    await SalesChannel.query(db)
      .findById(channelId)
      .patch({ productTrackingBy: 0 });
    const unauthorized = sale(19, ' No approver', '-unauthorized');
    orders.mockResolvedValue([unauthorized]);
    const refreshed = await post(route + '/sync', target).expect(200);
    expect(await recordsAfter(refreshed)).toContainEqual(
      expect.objectContaining({ orderId: String(unauthorized.id) }),
    );
    expect(await items.clone()).toHaveLength(5);

    await track(enabled.body.version, false);
    catalog.mockClear();
    const ignored = sale(17, ' After opt-out', '-disabled');
    orders.mockResolvedValue([ignored]);
    const disabled = await post(route + '/sync', target).expect(200);
    expect(await recordsAfter(disabled)).toContainEqual(
      expect.objectContaining({ orderId: String(ignored.id) }),
    );
    expect(catalog).not.toHaveBeenCalled();
    expect(await items.clone()).toHaveLength(5);
    expect(await links.clone()).toHaveLength(5);
  } finally {
    await post(route + '/status', {
      ...target,
      version: (await state(channelId)).version,
      status: 'disconnected',
    }).expect(200);
    await SalesChannelRecord.query(db).where({ channelId }).delete();
    await SalesChannel.query(db).findById(channelId).delete();
    await items.delete();
  }
}
it(
  'matches and saves WooCommerce order products only while opted in',
  productTracking,
);

/**
 * Change only customer tracking on the selected connection.
 */
function trackCustomers(channelId: number, version: number, enabled: boolean) {
  return request(app.getHttpServer())
    .put(route + '/preferences')
    .set(authHeaders())
    .send({
      channel_id: channelId,
      version,
      customer_tracking_enabled: enabled,
      stock_sync_enabled: false,
    })
    .expect(200);
}

/**
 * Exercise opt-in, matching, de-duplication and background imports with the tenant's real contacts.
 */
async function customerTracking() {
  mockWebhooks();
  const db = await getTenantDb();
  const currency = await getBaseCurrency();
  const date = moment.utc().format('YYYY-MM-DD');
  const prefix = randomBytes(6).toString('hex');
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  jest.spyOn(client, 'refunds').mockResolvedValue([]);

  /**
   * Build separate orders without using the buyer's name as an identity.
   */
  function sale(customerId: number, email: string): WooOrder {
    return {
      ...paidOrder(currency, date),
      customer_id: customerId,
      billing: { first_name: 'Alex', last_name: 'Smith', email },
    };
  }
  const known = sale(12, prefix + '-known@example.com');
  const sparse = sale(12, '');
  const incomplete = sale(12, '');
  delete incomplete.billing;
  const buyer = sale(13, prefix + '-new@example.com');
  buyer.billing = {
    ...buyer.billing,
    phone: '5551234',
    company: 'Workshop',
    address_1: '5 Main St',
    address_2: 'Suite 9',
    city: 'Tripoli',
    state: 'TR',
    country: 'LY',
    postcode: '123',
  };
  buyer.shipping = {
    address_1: '6 First St',
    city: 'Benghazi',
    country: 'LY',
    phone: '5558888',
  };
  const guest = sale(0, buyer.billing.email.toUpperCase());
  const ambiguous = sale(0, prefix + '-shared@example.com');
  const old = sale(14, prefix + '-old@example.com');
  old.date_paid_gmt = old.date_created_gmt = '2000-01-01T12:00:00';
  const conflicting = sale(15, known.billing.email);
  const orders = jest
    .spyOn(client, 'orders')
    .mockResolvedValue([
      incomplete,
      sparse,
      known,
      buyer,
      guest,
      ambiguous,
      old,
      conflicting,
      sale(15, buyer.billing.email),
    ]);
  const url = 'https://' + randomUUID() + '.example.test';
  const { callback, approval } = await beginAuthorization(0, url);
  await deliverKeys(callback).expect(200);
  const connected = await post(finish, approval).expect(200);
  const channelId = connected.body.id;
  const target = { channel_id: channelId };
  const customers = Customer.query(db).where('email', 'like', prefix + '%');
  const links = SalesChannelCustomer.query(db).where({ channelId });
  try {
    const local = {
      contactService: 'customer',
      contactType: 'individual',
      currencyCode: currency,
      active: true,
    };
    const existing = await Customer.query(db).insert({
      ...local,
      displayName: 'Original buyer',
      email: known.billing.email.toUpperCase(),
    });
    for (const displayName of ['First contact', 'Second contact'])
      await Customer.query(db).insert({
        ...local,
        displayName,
        email: ambiguous.billing.email,
      });
    expect(connected.body.customer_tracking_enabled).toBe(false);
    const before = await post(route + '/sync', target).expect(200);
    expect(await customers.clone()).toHaveLength(3);
    expect(await links.clone()).toHaveLength(0);

    const enabled = await trackCustomers(channelId, before.body.version, true);
    expect(enabled.body.customer_tracking_enabled).toBe(true);
    const response = await post(route + '/sync', target).expect(200);
    expect(orders.mock.calls[1][4]).toBe(true);
    expect(response.text).not.toContain(buyer.billing.email);
    const created = await Customer.query(db).findOne({
      email: buyer.billing.email,
    });
    expect(created).toMatchObject({
      contactType: 'business',
      currencyCode: currency,
      displayName: 'Workshop',
      firstName: 'Alex',
      lastName: 'Smith',
      companyName: 'Workshop',
      workPhone: '5551234',
      billingAddress1: '5 Main St',
      billingAddress2: 'Suite 9',
      billingAddressCity: 'Tripoli',
      billingAddressState: 'TR',
      billingAddressCountry: 'LY',
      billingAddressPostcode: '123',
      billingAddressEmail: buyer.billing.email,
      billingAddressPhone: '5551234',
      shippingAddress1: '6 First St',
      shippingAddressCity: 'Benghazi',
      shippingAddressCountry: 'LY',
      shippingAddressPhone: '5558888',
    });
    expect(await customers.clone()).toHaveLength(4);
    expect(await Customer.query(db).findById(existing.id)).toMatchObject({
      displayName: 'Original buyer',
    });
    expect(
      await links
        .clone()
        .select('externalId', 'customerId')
        .orderBy('externalId'),
    ).toEqual([
      { externalId: '12', customerId: existing.id },
      { externalId: '13', customerId: created.id },
    ]);
    const records = await recordsAfter(response);
    expect(JSON.stringify(records)).not.toContain(buyer.billing.email);
    const matched = new Map<string, number>();
    for (const record of records)
      matched.set(record.orderId, record.customerId);
    expect(matched.get(String(known.id))).toBe(existing.id);
    expect(matched.get(String(sparse.id))).toBe(existing.id);
    expect(matched.get(String(incomplete.id))).toBe(existing.id);
    expect(matched.get(String(conflicting.id))).toBeUndefined();
    expect(matched.get(String(buyer.id))).toBe(created.id);
    expect(matched.get(String(guest.id))).toBe(created.id);
    expect(matched.get(String(ambiguous.id))).toBeUndefined();
    expect(matched.has(String(old.id))).toBe(false);
    const saved = await SalesChannelRecord.query(db).findOne({
      channelId,
      orderId: String(buyer.id),
    });
    expect(saved.snapshot).not.toMatch(
      /@example.com|Workshop"|"Alex"|5 Main St|5551234/,
    );

    const changed = sale(13, prefix + '-changed@example.com');
    const single = jest.spyOn(client, 'order').mockResolvedValue(changed);
    await runSync(
      { orderId: String(changed.id), marker: 'a'.repeat(64) },
      SYNC_JOB,
      channelId,
    );
    expect(single.mock.calls[0][3]).toBe(true);
    expect(await channelRecords(channelId)).toContainEqual(
      expect.objectContaining({
        orderId: String(changed.id),
        customerId: created.id,
      }),
    );
    expect(await Customer.query(db).findById(created.id)).toMatchObject({
      email: buyer.billing.email,
    });
    await Customer.query(db).findById(existing.id).patch({ active: false });
    expect(await channelRecords(channelId)).toContainEqual(
      expect.objectContaining({
        orderId: String(known.id),
        status: 'review',
        issues: expect.arrayContaining([
          expect.stringMatching(/tracked customer is unavailable/),
        ]),
      }),
    );
    const newGuest = sale(0, prefix + '-guest@example.com');
    single.mockResolvedValue(newGuest);
    const change = { orderId: String(newGuest.id), marker: 'b'.repeat(64) };
    await runSync(change, SYNC_JOB, channelId);
    await runSync(change, SYNC_JOB, channelId);
    expect(await customers.clone()).toHaveLength(5);
    expect(await links.clone()).toHaveLength(2);

    await SalesChannel.query(db)
      .findById(channelId)
      .patch({ customerTrackingBy: null });
    const ignored = sale(16, prefix + '-ignored@example.com');
    orders.mockResolvedValue([ignored]);
    const unauthorized = await post(route + '/sync', target).expect(200);
    expect(await recordsAfter(unauthorized)).toContainEqual(
      expect.objectContaining({ orderId: String(ignored.id) }),
    );
    expect(await customers.clone()).toHaveLength(5);
    const disabled = await trackCustomers(
      channelId,
      enabled.body.version,
      false,
    );
    for (const record of await recordsAfter(disabled))
      expect(record.customerId).toBeUndefined();
    await post(route + '/sync', target).expect(200);
    expect(await customers.clone()).toHaveLength(5);
  } finally {
    await post(route + '/status', {
      ...target,
      version: (await state(channelId)).version,
      status: 'disconnected',
    }).expect(200);
    await SalesChannelRecord.query(db).where({ channelId }).delete();
    await SalesChannel.query(db).findById(channelId).delete();
    await customers.delete();
  }
}
it(
  'tracks WooCommerce customers only for eligible orders and authorized stores',
  customerTracking,
);

/**
 * Exercise opt-in, background posting and retries against real invoices and payments.
 */
async function automaticPosting() {
  mockWebhooks();
  const queue = app.get(WooCommerceAutoPostQueue);
  const check = jest.mocked(queue.enqueueCheck);
  const enqueue = jest.mocked(queue.enqueueOrders);
  const db = await getTenantDb();
  const currency = await getBaseCurrency();
  const date = moment.utc().subtract(1, 'day').format('YYYY-MM-DD');
  const ready = paidOrder(currency, date);
  const waiting = { ...paidOrder(currency, date), status: 'pending' };
  const review = { ...paidOrder(currency, date), status: 'cancelled' };
  const excluded = paidOrder(currency, date);
  const orders = [ready, waiting, review, excluded];
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  jest.spyOn(client, 'refunds').mockResolvedValue([]);
  jest.spyOn(client, 'orders').mockResolvedValue(orders);
  jest.spyOn(client, 'order').mockImplementation(
    /**
     * Revalidate each order against the store's latest status.
     */
    async (_url, _keys, id) =>
      orders.find(
        /**
         * Resolve the exact order requested by the worker or posting command.
         */
        (order) => String(order.id) === id,
      ),
  );
  const url = 'https://' + randomUUID() + '.example.test';
  const { callback, approval } = await beginAuthorization(0, url);
  await deliverKeys(callback).expect(200);
  const connected = await post(finish, approval).expect(200);
  const channelId = connected.body.id;
  const target = { channel_id: channelId };

  /**
   * Verify the requested scope and return only the jobs the readiness worker selected.
   */
  async function findReady(selection?: ChannelAutoPostSelection) {
    expect(check).toHaveBeenCalledTimes(1);
    const [[organizationId, storeId, scope]] = check.mock.calls;
    check.mockClear();
    expect([organizationId, storeId, scope]).toEqual([
      orgainzationId,
      channelId,
      selection,
    ]);
    expect(enqueue).not.toHaveBeenCalled();
    await runAutoPost(FIND_READY_JOB, {
      organizationId,
      channelId,
      ...(scope && { selection: scope }),
    });
    expect(enqueue).toHaveBeenCalledTimes(1);
    const [[tenant, store, jobs]] = enqueue.mock.calls;
    enqueue.mockClear();
    expect([tenant, store]).toEqual([organizationId, channelId]);
    return jobs;
  }

  /**
   * Deliver one queued revision independently so failures and replays are deterministic.
   */
  function postOrder({ id, revision }: ReturnType<typeof selectedOrder>) {
    return runAutoPost(POST_ORDER_JOB, {
      organizationId: orgainzationId,
      channelId,
      recordId: id,
      revision,
    });
  }

  /**
   * Change just the automatic posting preference on this connection.
   */
  function autoPost(version: number, enabled?: boolean) {
    return request(app.getHttpServer())
      .put(route + '/preferences')
      .set(authHeaders())
      .send({
        ...target,
        version,
        auto_post_enabled: enabled,
        stock_sync_enabled: false,
      });
  }

  /**
   * Simulate a preferences administrator without permission to record payments.
   */
  function denyPayments() {
    return jest.spyOn(Ability.prototype, 'can').mockImplementation(
      /**
       * Keep the other permissions of the test administrator.
       */
      (_action, subject) => subject !== AbilitySubject.PaymentReceive,
    );
  }

  try {
    expect(connected.body.auto_post_enabled).toBe(false);
    const customerId = await createCustomer(currency);
    const invoices = SaleInvoice.query(db).where({ customerId });
    const payments = PaymentReceived.query(db).where({ customerId });
    await request(app.getHttpServer())
      .put(route + '/mappings')
      .set(authHeaders())
      .send({
        ...target,
        ...connected.body.mappings,
        customer_id: customerId,
        confirm_non_inventory: true,
        gateways: [
          {
            method: ready.payment_method,
            clearing_account_id: await createBankAccount(),
          },
        ],
        taxes: [{ rate_id: '7', tax_rate_id: await createTaxRate(10) }],
      })
      .expect(200);
    const synced = await post(route + '/sync', target).expect(200);
    const { version } = synced.body;
    const records = await recordsAfter(synced);
    expect(records).toMatchObject([
      { orderId: String(excluded.id), status: 'ready' },
      { status: 'review' },
      { status: 'waiting' },
      { status: 'ready' },
    ]);
    await post(bulkAction, {
      ...target,
      action: 'exclude',
      records: [selectedOrder(records[0])],
    }).expect(200);
    const denied = denyPayments();
    await autoPost(version, true).expect(403);
    denied.mockRestore();
    expect(await invoices.clone()).toHaveLength(0);
    expect(check).not.toHaveBeenCalled();

    const enabled = await autoPost(version, true).expect(200);
    expect(enabled.body.auto_post_enabled).toBe(true);
    const enabledOrders = await recordsAfter(enabled);
    expect(enabledOrders).toMatchObject([
      { status: 'excluded' },
      { status: 'review' },
      { status: 'waiting' },
      { orderId: String(ready.id), status: 'ready' },
    ]);
    const initial = await findReady();
    expect(initial).toEqual([selectedOrder(enabledOrders[3])]);
    expect(await invoices.clone()).toHaveLength(0);
    await autoPost(version, false).expect(409);
    const unchanged = await autoPost(enabled.body.version).expect(200);
    expect(unchanged.body.auto_post_enabled).toBe(true);

    // Opting out invalidates queued work even if the store is re-enabled before delivery.
    const disabled = await autoPost(unchanged.body.version, false).expect(200);
    expect(disabled.body.auto_post_enabled).toBe(false);
    await postOrder(initial[0]);
    await post(route + '/sync', target).expect(200);
    expect(check).not.toHaveBeenCalled();
    expect(await invoices.clone()).toHaveLength(0);
    const resumed = await autoPost(disabled.body.version, true).expect(200);
    const resumedOrders = await recordsAfter(resumed);
    const current = await findReady();
    expect(current).toEqual([selectedOrder(resumedOrders[3])]);
    expect(current[0].revision).not.toBe(initial[0].revision);
    await postOrder(initial[0]);
    expect(await invoices.clone()).toHaveLength(0);

    // Restoring a single order must not enqueue another ready order from this store.
    const restored = await post(bulkAction, {
      ...target,
      action: 'restore',
      records: [selectedOrder(resumedOrders[0])],
    }).expect(200);
    const restoredJobs = await findReady({ recordIds: [records[0].id] });
    expect(restoredJobs).toEqual([
      selectedOrder((await recordsAfter(restored))[0]),
    ]);
    await post(bulkAction, {
      ...target,
      action: 'exclude',
      records: restoredJobs,
    }).expect(200);
    await postOrder(restoredJobs[0]);
    expect((await channelRecords(channelId))[0].status).toBe('excluded');
    expect(await invoices.clone()).toHaveLength(0);

    // A worker starts without a browser user and must recheck the original approver.
    waiting.status = 'completed';
    const change = { orderId: String(waiting.id), marker: 'a'.repeat(64) };
    await runSync(change, SYNC_JOB, channelId);
    const webhook = await findReady({ orderId: change.orderId });
    expect(webhook).toEqual([
      selectedOrder((await channelRecords(channelId))[2]),
    ]);
    const revoked = denyPayments();
    await postOrder(webhook[0]);
    revoked.mockRestore();
    expect((await channelRecords(channelId))[2].status).toBe('ready');
    await postOrder(current[0]);
    const refreshed = await channelRecords(channelId);
    expect(refreshed[3]).toMatchObject({
      status: 'posted',
      invoiceId: expect.any(Number),
      paymentId: expect.any(Number),
    });
    const selectable = await recordPage({ ...target, selectable_only: true });
    expect(selectable.pagination.total).toBe(3);
    expect(selectable.data).toEqual(refreshed.slice(0, 3));
    await runSync(change, SYNC_JOB, channelId);
    const retry = await findReady({ orderId: change.orderId });
    expect(retry).toEqual(webhook);
    await postOrder(retry[0]);
    await postOrder(retry[0]);
    const posted = await SalesChannelRecord.query(db)
      .where({ channelId })
      .whereNotNull('paymentClaim')
      .select('orderId', 'actionBy')
      .orderBy('id');
    expect(posted).toEqual([
      { orderId: String(ready.id), actionBy: authenticatedUserId },
      { orderId: String(waiting.id), actionBy: authenticatedUserId },
    ]);
    expect(await invoices.clone()).toHaveLength(2);
    expect(await payments.clone()).toHaveLength(2);

    // Undo must survive a queued retry and the next sync even while automatic posting is enabled.
    const automatic = (await channelRecords(channelId))[2];
    const path = route + '/records/' + automatic.id + '/action';
    await post(path, {
      ...target,
      action: 'undo',
      revision: automatic.revision,
      confirmed: true,
    }).expect(200);
    expect(check).not.toHaveBeenCalled();
    await postOrder(retry[0]);
    await runSync(change, SYNC_JOB, channelId);
    expect(await findReady({ orderId: change.orderId })).toEqual([]);
    const undone = (await channelRecords(channelId))[2];
    expect(undone.status).toBe('excluded');
    expect(await invoices.clone()).toHaveLength(1);
    expect(await payments.clone()).toHaveLength(1);
    await post(path, {
      ...target,
      action: 'restore',
      revision: undone.revision,
    }).expect(200);
    const repost = await findReady({ recordIds: [undone.id] });
    expect(repost).toHaveLength(1);
    await postOrder(repost[0]);
    expect(await invoices.clone()).toHaveLength(2);
    expect(await payments.clone()).toHaveLength(2);

    // A failed collection rolls back its own invoice while another ready order posts.
    orders.push(paidOrder(currency, date), paidOrder(currency, date));
    await post(route + '/sync', target).expect(200);
    const pair = await findReady();
    expect(pair).toHaveLength(2);
    expect(await invoices.clone()).toHaveLength(2);
    const collect = jest
      .spyOn(CreatePaymentReceivedService.prototype, 'createPaymentReceived')
      .mockRejectedValueOnce(new ConflictException('Collection failed.'));
    await expect(postOrder(pair[0])).rejects.toThrow(
      /^WooCommerce automatic posting failed\.$/,
    );
    await postOrder(pair[1]);
    expect(collect).toHaveBeenCalledTimes(2);
    collect.mockRestore();
    expect(await invoices.clone()).toHaveLength(3);
    expect(await payments.clone()).toHaveLength(3);
    await postOrder(pair[0]);
    expect(await invoices.clone()).toHaveLength(4);
    expect(await payments.clone()).toHaveLength(4);

    // Restoring an eligible order also uses the store's posting preference.
    const selection = (await channelRecords(channelId)).find(
      /**
       * Select the original excluded row despite newer orders.
       */
      (row) => row.orderId === String(excluded.id),
    );
    await post(bulkAction, {
      ...target,
      action: 'restore',
      records: [selectedOrder(selection)],
    }).expect(200);
    const jobs = await findReady({ recordIds: [selection.id] });
    expect(jobs).toHaveLength(1);
    await postOrder(jobs[0]);
    expect(await invoices.clone()).toHaveLength(5);

    // A large interactive sync hands every ready order to the posting queue and skips duplicates.
    for (let i = 0; i < 6; i++) orders.push(paidOrder(currency, date));
    orders.push({
      ...paidOrder(currency, date),
      transaction_id: ready.transaction_id,
    });
    const batch = await post(route + '/sync', target).expect(200);
    expect((await recordsAfter(batch))[0].status).toBe('review');
    const batchJobs = await findReady();
    expect(batchJobs).toHaveLength(6);
    expect(await invoices.clone()).toHaveLength(5);
    for (const job of batchJobs) await postOrder(job);
    expect(await invoices.clone()).toHaveLength(11);
    expect(await payments.clone()).toHaveLength(11);

    // A sale with a refund needs credit permissions before *any* document can be issued.
    const refunded = paidOrder(currency, date);
    refunded.status = 'refunded';
    refunded.refunds = [{ id: 77, total: '-' + refunded.total }];
    orders.push(refunded);
    jest.spyOn(client, 'refundsById').mockResolvedValue([
      {
        id: 77,
        parent_id: refunded.id,
        amount: refunded.total,
        date_created_gmt: refunded.date_paid_gmt,
        refunded_payment: true,
        line_items: [],
      },
    ]);
    const refundChange = {
      orderId: String(refunded.id),
      marker: 'b'.repeat(64),
    };
    await runSync(refundChange, SYNC_JOB, channelId);
    const refundJobs = await findReady({ orderId: refundChange.orderId });
    expect(refundJobs).toHaveLength(1);
    const denyCredits = jest.spyOn(Ability.prototype, 'can').mockImplementation(
      /**
       * Keep permission to create invoices and payments while denying credits.
       */
      (_action, subject) => subject !== AbilitySubject.CreditNote,
    );
    await postOrder(refundJobs[0]);
    denyCredits.mockRestore();
    expect(await invoices.clone()).toHaveLength(11);
    await runSync(refundChange, SYNC_JOB, channelId);
    const refundRetry = await findReady({ orderId: refundChange.orderId });
    expect(refundRetry).toEqual(refundJobs);
    await postOrder(refundRetry[0]);
    expect((await channelRecords(channelId))[0]).toMatchObject({
      status: 'posted',
      refunds: [
        {
          creditNoteId: expect.any(Number),
          refundPaymentId: expect.any(Number),
        },
      ],
    });
  } finally {
    const disconnected = await post(route + '/status', {
      ...target,
      version: (await state(channelId)).version,
      status: 'disconnected',
    }).expect(200);
    await SalesChannelRefund.query(db).where({ channelId }).delete();
    await SalesChannelRecord.query(db).where({ channelId }).delete();
    await SalesChannel.query(db).findById(channelId).delete();
    expect(disconnected.body.auto_post_enabled).toBe(false);
  }
}
it(
  'automatically posts only ready WooCommerce orders while authorized and opted in',
  automaticPosting,
);

/**
 * Reverse two partial refunds, one paid and one still open, with their original taxable sale.
 */
async function undoRefundedOrder() {
  mockWebhooks();
  const db = await getTenantDb();
  const date = moment.utc().subtract(1, 'day').format('YYYY-MM-DD');
  const sale = paidOrder(await getBaseCurrency(), date);
  const refunds: WooRefund[] = [71, 72].map(
    /**
     * Each refund credits one unit and its tax, with only the first payment confirmed.
     */
    (id) => ({
      id,
      parent_id: sale.id,
      date_created_gmt: sale.date_paid_gmt,
      amount: '22',
      refunded_payment: id === 71,
      line_items: [
        {
          ...sale.line_items[0],
          id,
          quantity: -1,
          total: '-20',
          total_tax: '-2',
          taxes: [{ id: 7, total: '-2' }],
        },
      ],
    }),
  );
  sale.refunds = refunds.map(
    /**
     * Keep the order summary in agreement with the individual credits.
     */
    ({ id, amount }) => ({ id, total: '-' + amount }),
  );
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  jest.spyOn(client, 'orders').mockResolvedValue([sale]);
  jest.spyOn(client, 'order').mockResolvedValue(sale);
  jest.spyOn(client, 'refunds').mockResolvedValue(refunds);
  const details = jest.spyOn(client, 'refundsById').mockResolvedValue(refunds);
  const url = 'https://' + randomUUID() + '.example.test';
  const { callback, approval } = await beginAuthorization(0, url);
  await deliverKeys(callback).expect(200);
  const connected = await post(finish, approval).expect(200);
  const channelId = connected.body.id;
  const target = { channel_id: channelId };
  try {
    const bank = await createBankAccount();
    const customerId = await createCustomer(sale.currency);
    const taxRateId = await createTaxRate(10);
    const mappings = {
      ...target,
      ...connected.body.mappings,
      customer_id: customerId,
      confirm_non_inventory: true,
      gateways: [{ method: sale.payment_method, clearing_account_id: bank }],
      taxes: [{ rate_id: '7', tax_rate_id: taxRateId }],
    };
    for (const invalid of [
      { taxes: [{ rate_id: 'tax-us', tax_rate_id: taxRateId }] },
      { gateways: [{ method: 'test/payment', clearing_account_id: bank }] },
    ]) {
      await request(app.getHttpServer())
        .put(route + '/mappings')
        .set(authHeaders())
        .send({ ...mappings, ...invalid })
        .expect(400);
    }
    await request(app.getHttpServer())
      .put(route + '/mappings')
      .set(authHeaders())
      .send(mappings)
      .expect(200);
    const synced = await post(route + '/sync', target).expect(200);
    const [ready] = await recordsAfter(synced);
    const path = route + '/records/' + ready.id + '/action';
    const approve = { ...target, confirmed: true, action: 'post' };
    const response = await post(path, {
      ...approve,
      revision: ready.revision,
    }).expect(200);
    const [posted] = await recordsAfter(response);
    expect(posted).toMatchObject({
      status: 'posted',
      canUndo: true,
      refunds: [
        {
          creditNoteId: expect.any(Number),
          refundPaymentId: expect.any(Number),
        },
        { creditNoteId: expect.any(Number), paid: false },
      ],
    });
    const [paid, open] = posted.refunds;
    expect(open.refundPaymentId).toBeUndefined();
    const undo = {
      ...target,
      action: 'undo',
      revision: posted.revision,
      confirmed: true,
    };
    await post(path, { ...undo, confirmed: false }).expect(400);
    // A same-total edit to the deposit account is invisible to the provider fingerprint.
    const changedBank = await createBankAccount();
    await PaymentReceived.query(db)
      .findById(posted.paymentId)
      .patch({ depositAccountId: changedBank });
    await post(path, undo).expect(409);
    await PaymentReceived.query(db)
      .findById(posted.paymentId)
      .patch({ depositAccountId: bank });
    for (const [permission, resource] of [
      ['Delete', AbilitySubject.SaleInvoice],
      ['Delete', AbilitySubject.PaymentReceive],
      ['Delete', AbilitySubject.CreditNote],
      ['Refund', AbilitySubject.CreditNote],
    ]) {
      const denied = jest.spyOn(Ability.prototype, 'can').mockImplementation(
        /**
         * Remove only one native permission and retain access to the connector.
         */
        (action, subject) => action !== permission || subject !== resource,
      );
      try {
        expect((await channelRecords(channelId))[0].canUndo).toBeFalsy();
        await post(path, undo).expect(403);
      } finally {
        denied.mockRestore();
      }
    }
    // A newly confirmed return at the store changes the evidence that was reviewed.
    details.mockResolvedValueOnce([
      refunds[0],
      { ...refunds[1], refunded_payment: true },
    ]);
    await post(path, undo).expect(409);

    // An independent return of funds on the open credit does not belong to this posting.
    const external = await post(
      '/credit-notes/' + open.creditNoteId + '/refunds',
      {
        date: open.date,
        fromAccountId: bank,
        amount: 1,
        referenceNo: randomUUID(),
      },
    ).expect(201);
    await post(path, undo).expect(409);
    await request(app.getHttpServer())
      .delete('/credit-notes/refunds/' + external.body.id)
      .set(authHeaders())
      .expect(200);

    const reconciliation = await reconcileEntry(
      bank,
      paid.date,
      -paid.amount,
      'RefundCreditNote',
      paid.refundPaymentId,
      2,
    );
    try {
      await expectLocked(post(path, undo), reconciliation);
    } finally {
      await undoReconciliation(reconciliation);
    }

    const credits = [paid.creditNoteId, open.creditNoteId];
    /**
     * Capture the exact native rows to check both rollback and cleanup of every posting.
     */
    async function documents() {
      return {
        invoice: await SaleInvoice.query(db).findById(posted.invoiceId),
        payment: await PaymentReceived.query(db).findById(posted.paymentId),
        allocation: await PaymentReceivedEntry.query(db).where({
          invoiceId: posted.invoiceId,
        }),
        claims: await SalesChannelRefund.query(db)
          .where({ recordId: posted.id })
          .orderBy('id'),
        credits: await CreditNote.query(db).findByIds(credits).orderBy('id'),
        refunds: await RefundCreditNote.query(db).whereIn(
          'creditNoteId',
          credits,
        ),
        taxes: await TaxRateTransaction.query(db).where({
          referenceType: 'SaleInvoice',
          referenceId: posted.invoiceId,
        }),
        ledger: await AccountTransaction.query(db)
          .whereInComposite(
            ['referenceType', 'referenceId'],
            [
              ['SaleInvoice', posted.invoiceId],
              ['PaymentReceive', posted.paymentId],
              ['CreditNote', paid.creditNoteId],
              ['CreditNote', open.creditNoteId],
              ['RefundCreditNote', paid.refundPaymentId],
            ],
          )
          .orderBy('id'),
      };
    }
    const before = await documents();
    expect(before.taxes).toHaveLength(1);
    expect(before.claims).toHaveLength(2);
    expect(before.ledger.length).toBeGreaterThan(0);
    const remove = DeleteSaleInvoice.prototype.deleteSaleInvoice;
    let deleted = false;
    const failure = jest
      .spyOn(DeleteSaleInvoice.prototype, 'deleteSaleInvoice')
      .mockImplementationOnce(
        /**
         * Fail after the native invoice, payment, credit and refund deletes have run.
         */
        async function (this: DeleteSaleInvoice, id, trx) {
          await remove.call(this, id, trx);
          deleted = true;
          throw new ConflictException('Rollback the completed deletion.');
        },
      );
    await post(path, undo).expect(409);
    expect(deleted).toBe(true);
    failure.mockRestore();
    expect(await documents()).toEqual(before);
    expect((await channelRecords(channelId))[0]).toEqual(posted);

    const results = await Promise.all([post(path, undo), post(path, undo)]);
    expect([results[0].status, results[1].status].sort()).toEqual([200, 409]);
    const [excluded] = await channelRecords(channelId);
    expect(excluded.status).toBe('excluded');
    expect(excluded.refundTotal).toBe(44);
    expect(excluded.refunds).toHaveLength(2);
    for (const refund of excluded.refunds) {
      expect(refund.creditNoteId).toBeUndefined();
      expect(refund.refundPaymentId).toBeUndefined();
    }
    expect(
      await SalesChannelRecord.query(db).findById(posted.id),
    ).toMatchObject({
      invoiceId: null,
      paymentId: null,
      postedHash: null,
      postedDocumentHash: null,
      paymentClaim: null,
      actionBy: authenticatedUserId,
    });
    expect(await documents()).toEqual({
      invoice: undefined,
      payment: undefined,
      allocation: [],
      claims: [],
      credits: [],
      refunds: [],
      taxes: [],
      ledger: [],
    });

    // A stale Undo cannot delete newly posted documents with the same provider references.
    const restored = await post(path, {
      ...target,
      action: 'restore',
      revision: excluded.revision,
    }).expect(200);
    const repost = await post(path, {
      ...approve,
      revision: (await recordsAfter(restored))[0].revision,
    }).expect(200);
    const [reposted] = await recordsAfter(repost);
    expect(reposted.invoiceId).not.toBe(posted.invoiceId);
    expect(reposted.paymentId).not.toBe(posted.paymentId);
    expect(reposted.refunds[0].refundPaymentId).toEqual(expect.any(Number));
    expect(reposted.refunds[1].refundPaymentId).toBeUndefined();
    await post(path, undo).expect(409);
    expect((await channelRecords(channelId))[0]).toEqual(reposted);
    expect(
      await SalesChannelRefund.query(db).where({ recordId: posted.id }),
    ).toHaveLength(2);
    // Existing orders with verified source details and matching mappings can also be undone.
    await SalesChannelRecord.query(db)
      .findById(posted.id)
      .patch({ postedDocumentHash: null });
    const [legacy] = await channelRecords(channelId);
    await post(path, { ...undo, revision: legacy.revision }).expect(200);
    expect((await channelRecords(channelId))[0].status).toBe('excluded');
  } finally {
    await post(route + '/status', {
      ...target,
      version: (await state(channelId)).version,
      status: 'disconnected',
    }).expect(200);
    await SalesChannelRefund.query(db).where({ channelId }).delete();
    await SalesChannelRecord.query(db).where({ channelId }).delete();
    await SalesChannel.query(db).findById(channelId).delete();
  }
}
it(
  'undoes an order with an open credit and a paid refund atomically and protects later postings',
  undoRefundedOrder,
);

/**
 * Sends the preference as the webapp would, including the reviewed store version.
 */
function setStockSync(version: number, enabled: unknown) {
  return request(app.getHttpServer())
    .put(route + '/preferences')
    .set(authHeaders())
    .send({ version, stock_sync_enabled: enabled });
}

/**
 * Insert each inventory fixture separately because MariaDB returns only one generated ID per insert.
 */
async function insertStockItems(db: Knex, items: PartialModelObject<Item>[]) {
  for (const item of items) await Item.query(db).insert(item);
}

/**
 * Exercises opt-in, committed movements, retry and opt-out using a real tenant and a simulated store.
 */
async function stockPreferences() {
  mockWebhooks();
  // Keep the delayed cost worker from outliving the temporary item and its adjustment.
  const costing = app.get(InventoryComputeCostService);
  jest.spyOn(costing, 'scheduleComputeItemCost').mockResolvedValue({
    jobId: 'stock-test',
    message: 'Skipped for stock test',
  });
  jest
    .spyOn(costing, 'markItemsCostComputeRunning')
    .mockResolvedValue(undefined);
  const db = await getTenantDb();
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  jest.spyOn(client, 'orders').mockResolvedValue([]);
  jest.spyOn(client, 'refunds').mockResolvedValue([]);
  const enqueue = jest.mocked(app.get(WooCommerceSyncQueue).enqueueStock);
  const sku = 'BC-' + randomUUID();
  const writes: number[] = [];
  const sync = jest.spyOn(client, 'syncStock').mockImplementation(
    /**
     * Record only writes that pass the final preflight in the actual worker context.
     */
    async (url, _keys, item, quantity, canWrite) => {
      if (url !== storeUrl || item.sku !== sku) return 'unmatched';
      const allowed = await canWrite({ matchedBy: 'sku', sku });
      if (allowed === 'unmatched') return 'unmatched';
      if (!allowed) return 'stale';
      writes.push(quantity);
      return 'sku';
    },
  );
  const initial = await state();
  await setStockSync(initial.version, true).expect(409);
  const { callback, approval } = await beginAuthorization(initial.version);
  await deliverKeys(callback).expect(200);
  const connected = await post(finish, approval).expect(200);
  const { version } = connected.body;
  const item = {
    type: 'inventory',
    inventoryAccountId: 1007,
    active: true,
    sellable: true,
    quantityOnHand: 5,
  };
  const duplicate = sku + '-duplicate';
  const codes = [
    sku,
    duplicate,
    sku + '-inactive',
    sku + '-purchase',
    sku + '-service',
  ];
  try {
    expect(connected.body.stock_sync_enabled).toBe(false);
    await insertStockItems(db, [
      { ...item, code: sku, name: sku },
      { ...item, code: duplicate },
      { ...item, code: duplicate },
      { ...item, code: codes[2], active: false },
      { ...item, code: codes[3], sellable: false },
      { ...item, code: codes[4], type: 'service' },
    ]);
    const { id: itemId } = await Item.query(db)
      .select('id')
      .findOne({ code: sku });
    await runSync(undefined, STOCK_JOB);
    expect(sync).not.toHaveBeenCalled();
    await setStockSync(version, 'false').expect(400);
    const saved = await setStockSync(version, true).expect(200);
    expect(saved.body).toMatchObject({
      stock_sync_enabled: true,
      version: version + 1,
    });
    expect(enqueue).toHaveBeenCalledWith(orgainzationId, connected.body.id);
    await setStockSync(version, false).expect(409);
    await runSync(undefined, STOCK_JOB);
    expect(writes).toEqual([5]);
    for (const [, , candidate] of sync.mock.calls) {
      if (candidate.sku.startsWith(sku)) expect(candidate.sku).toBe(sku);
    }
    enqueue.mockClear();
    sync.mockClear();
    await runSync();
    expect(enqueue).toHaveBeenCalledWith(orgainzationId, connected.body.id);
    await runSync(undefined, STOCK_JOB);
    expect(sync).not.toHaveBeenCalled();

    enqueue.mockClear();
    const adjustment = await post('/inventory-adjustments/quick', {
      date: '2026-01-05',
      type: 'increment',
      adjustmentAccountId: 1001,
      reason: 'Stock test',
      referenceNo: sku.slice(0, 12),
      itemId,
      quantity: 3,
      cost: 4,
      publish: true,
      warehouseId: 1,
      branchId: 1,
    }).expect(201);
    // Await the subscriber's post-commit query independently of the HTTP response.
    for (let i = 0; i < 50 && !enqueue.mock.calls.length; i++)
      await new Promise(
        /**
         * Allow the after-commit hook to finish on a separate connection.
         */
        (resolve) => setTimeout(resolve, 10),
      );
    expect(enqueue).toHaveBeenCalledWith(orgainzationId, connected.body.id);
    await runSync(undefined, STOCK_JOB);
    expect(writes).toEqual([5, 8]);
    await request(app.getHttpServer())
      .delete('/inventory-adjustments/' + adjustment.body.id)
      .set(authHeaders())
      .expect(200);
    sync.mockRejectedValueOnce(new Error('Temporary store failure'));
    await runSync(undefined, STOCK_JOB);
    const checkpoint = SalesChannelStock.query(db).where({ itemId });
    expect((await checkpoint.clone().first()).retryAt).toBeTruthy();
    await checkpoint.clone().patch({ retryAt: new Date(0) });
    await runSync(undefined, STOCK_JOB);
    expect(writes).toEqual([5, 8, 5]);

    const paused = await post(route + '/status', {
      version: saved.body.version,
      status: 'paused',
    }).expect(200);
    await Item.query(db).findById(itemId).patch({ quantityOnHand: -2 });
    await runSync(undefined, STOCK_JOB);
    const disabled = await setStockSync(paused.body.version, false).expect(200);
    const resumed = await post(route + '/status', {
      version: disabled.body.version,
      status: 'connected',
    }).expect(200);
    await runSync(undefined, STOCK_JOB);
    expect(writes).toEqual([5, 8, 5]);
    await setStockSync(resumed.body.version, true).expect(200);
    await runSync(undefined, STOCK_JOB);
    expect(writes).toEqual([5, 8, 5, 0]);
  } finally {
    await disconnectTestStore();
    await Item.query(db).whereIn('code', codes).delete();
  }
  expect((await state()).stockSyncEnabled).toBe(false);
}
it(
  'publishes only eligible stock after an explicit versioned opt-in',
  stockPreferences,
);

/** A second adapter can publish stock without WooCommerce credentials or a remote catalog. */
it('rechecks a changed balance and checkpoints only the confirmed quantity for its provider', async () => {
  const db = await getTenantDb();
  const service = new ChannelStockService(
    jest.fn().mockReturnValue(Item.bindKnex(db)),
    jest.fn().mockReturnValue(SalesChannel.bindKnex(db)),
    jest.fn().mockReturnValue(SalesChannelStock.bindKnex(db)),
  );
  const source = testConnector('test-stock');
  const address = 'https://' + randomUUID() + '.example.test';
  const store = await SalesChannel.query(db).insert({
    provider: source.provider,
    name: 'Test inventory',
    storeUrl: address,
    storeUrlHash: storeUrlHash(address),
    credentials: 'test-credentials',
    status: 'connected',
    stockSyncVersion: 1,
  });
  const sku = 'Stock-' + randomUUID();
  try {
    const item = await Item.query(db).insert({
      type: 'inventory',
      active: true,
      sellable: true,
      code: sku,
      name: sku,
      quantityOnHand: 3,
    });
    const writes: number[] = [];
    /** Simulate a local movement while the adapter is looking up its inventory target. */
    const publish: ChannelStockPublisher = async (balance, canWrite) => {
      if (balance.itemId !== item.id) return 'unmatched';
      if (balance.quantity === 3)
        await Item.query(db).findById(item.id).patch({ quantityOnHand: 7 });
      if ((await canWrite({ sku, matchedBy: 'sku' })) !== true) return 'stale';
      writes.push(balance.quantity);
      return 'sku';
    };
    const createPublisher = jest.fn().mockReturnValue(publish);
    const connector = {
      ...source,
      capabilities: { ...source.capabilities, stockSync: true },
      stock: { createPublisher },
      requestStockSync: jest.fn(),
    };
    const checkpoint = SalesChannelStock.query(db).where({
      channelId: store.id,
      itemId: item.id,
    });
    expect(await service.sync(connector, store.id)).toBe(true);
    expect(writes).toEqual([]);
    expect(await checkpoint.clone().first()).toBeUndefined();
    expect(await service.sync(connector, store.id)).toBe(false);
    expect(writes).toEqual([7]);
    expect(await checkpoint.clone().first()).toMatchObject({
      stockSyncVersion: 1,
      sku,
      quantity: 7,
      itemName: null,
      retryAt: null,
    });
    expect(await service.sync(connector, store.id)).toBe(false);
    expect(createPublisher).toHaveBeenCalledTimes(2);
  } finally {
    await SalesChannel.query(db).deleteById(store.id);
    await Item.query(db).where({ code: sku }).delete();
  }
});

/**
 * Verifies that a full batch of deferred failures leaves later products eligible.
 */
async function stockBatchRetries() {
  mockWebhooks();
  const db = await getTenantDb();
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  const sync = jest.spyOn(client, 'syncStock').mockResolvedValue('unmatched');
  const { callback, approval } = await beginAuthorization(
    (await state()).version,
  );
  await deliverKeys(callback).expect(200);
  const connected = await post(finish, approval).expect(200);
  const prefix = 'Retry-' + randomUUID();
  const items = Array.from(
    { length: 26 },
    /**
     * Give each product a distinct code so it qualifies for stock sync.
     */
    (_, index) => ({
      code: prefix + index,
      name: prefix + index,
      type: 'inventory',
      active: true,
      sellable: true,
      quantityOnHand: 5,
    }),
  );
  try {
    await setStockSync(connected.body.version, true).expect(200);
    await runSync(undefined, STOCK_JOB);
    await insertStockItems(db, items);
    sync.mockClear().mockRejectedValue(new Error('Temporary store failure'));
    await expect(runSync(undefined, STOCK_JOB)).rejects.toBeInstanceOf(
      DelayedError,
    );
    expect(sync).toHaveBeenCalledTimes(25);
    const deferred = SalesChannelStock.query(db)
      .where('sku', 'like', prefix + '%')
      .whereNotNull('retryAt');
    expect(await deferred.clone()).toHaveLength(25);

    sync.mockResolvedValueOnce('sku');
    await runSync(undefined, STOCK_JOB);
    expect(sync).toHaveBeenCalledTimes(26);
    expect(sync.mock.calls[25][2].sku).toBe(items[25].code);

    // A full batch with only deferred retries left must release the queue.
    await deferred.patch({ retryAt: new Date(0) });
    sync.mockClear();
    await runSync(undefined, STOCK_JOB);
    expect(sync).toHaveBeenCalledTimes(25);
  } finally {
    await disconnectTestStore();
    await Item.query(db)
      .where('code', 'like', prefix + '%')
      .delete();
  }
}
it('continues past a full batch of failed stock updates', stockBatchRetries);

/**
 * Exercises stock selection, local conflicts and rename checkpoints through the real client.
 */
async function stockNameMatching() {
  mockWebhooks();
  const db = await getTenantDb();
  const client = app.get(WooCommerceClient);
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  const prefix = 'Stock-' + randomUUID();
  const ownerSku = prefix + '-sku';
  let optOutVersion: number | undefined;
  const products = [
    { id: 21, sku: ownerSku, name: prefix + ' Reserved' },
    { id: 22, sku: prefix + '-store', name: prefix + ' Uncoded' },
    { id: 23, sku: '', name: prefix + ' Local code' },
    { id: 24, sku: '', name: prefix + ' Duplicate' },
  ];
  const get = jest.spyOn(axios, 'get').mockImplementation(
    /**
     * Return only the requested store candidates, keeping all network traffic simulated.
     */
    async (_url, config) => {
      const { sku, search } = config.params;
      if (sku === ownerSku && optOutVersion !== undefined)
        await setStockSync(optOutVersion, false).expect(200);
      const data = [];
      for (const product of products) {
        if (
          sku
            ? product.sku !== sku
            : product.name.toLowerCase() !== search.toLowerCase()
        )
          continue;
        data.push({
          ...product,
          type: 'simple',
          parent_id: 0,
          manage_stock: true,
          stock_quantity: 0,
        });
      }
      const count = String(data.length);
      return {
        data,
        headers: { 'x-wp-total': count, 'x-wp-totalpages': count },
      };
    },
  );
  const writes: [number, number][] = [];
  jest.spyOn(axios, 'put').mockImplementation(
    /**
     * Record which store product would receive each local quantity.
     */
    async (url, body: { stock_quantity: number }) => {
      const id = Number(url.split('/').pop());
      const product = products.find(
        /**
         * Match the requested WooCommerce product ID.
         */
        (entry) => entry.id === id,
      );
      writes.push([id, body.stock_quantity]);
      return { data: { ...product, ...body, manage_stock: true }, headers: {} };
    },
  );
  const { callback, approval } = await beginAuthorization(
    (await state()).version,
  );
  await deliverKeys(callback).expect(200);
  const connected = await post(finish, approval).expect(200);
  const item = { type: 'inventory', active: true, sellable: true };
  try {
    await insertStockItems(db, [
      { ...item, code: ownerSku, name: prefix + ' Owner', quantityOnHand: 4 },
      { ...item, code: null, name: products[0].name, quantityOnHand: 99 },
      { ...item, code: null, name: prefix + ' UNCODED', quantityOnHand: 6 },
      {
        ...item,
        code: prefix + '-local',
        name: products[2].name,
        quantityOnHand: 8,
      },
      { ...item, code: '', name: products[3].name, quantityOnHand: 1 },
      { ...item, code: null, name: prefix + ' DUPLICATE\t', quantityOnHand: 2 },
    ]);
    const enabled = await setStockSync(connected.body.version, true).expect(
      200,
    );
    await runSync(undefined, STOCK_JOB);
    expect(writes).toEqual([
      [21, 4],
      [22, 6],
      [23, 8],
    ]);
    get.mockClear();
    await Item.query(db)
      .where({ code: ownerSku })
      .patch({ name: prefix + ' Updated owner' });
    await runSync(undefined, STOCK_JOB);
    expect(get).not.toHaveBeenCalled();

    products[1].name = prefix + ' Renamed';
    await Item.query(db)
      .where({ name: prefix + ' UNCODED' })
      .patch({ name: products[1].name });
    await runSync(undefined, STOCK_JOB);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0][1].params.search).toBe(products[1].name);
    expect(writes).toEqual([
      [21, 4],
      [22, 6],
      [23, 8],
      [22, 6],
    ]);

    // Opting out during the lookup must preserve the last confirmed balance.
    optOutVersion = enabled.body.version;
    await Item.query(db).where({ code: ownerSku }).patch({ quantityOnHand: 9 });
    await runSync(undefined, STOCK_JOB);
    expect((await state()).stockSyncEnabled).toBe(false);
    expect(writes).toHaveLength(4);
    expect(
      await SalesChannelStock.query(db).findOne({
        channelId: connected.body.id,
        sku: ownerSku,
      }),
    ).toMatchObject({ quantity: 4, retryAt: null });
  } finally {
    await disconnectTestStore();
    await Item.query(db)
      .where('name', 'like', prefix + '%')
      .delete();
  }
}
it(
  'uses unique names when a SKU is missing and respects existing SKU ownership',
  stockNameMatching,
);

/**
 * Rolls back both hooks when the store reports success without reaching the delivery endpoint.
 */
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

/**
 * Cancels an authorization without connecting the store or accepting a delayed delivery.
 */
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

/**
 * Exercises the real Redis transitions across competing requests and an expired grant.
 */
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

/**
 * Checks posting, rollback and replay using native tenant records and a simulated store.
 */
async function approveSale(currency = '', cashOnDelivery = false) {
  if (currency) useBaseCurrency(currency);
  const initial = await state();
  // Never reconfigure an unrelated store when reusing an existing test tenant.
  if (initial.storeUrl) expect(initial.storeUrl).toBe(storeUrl);
  const date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const sale = paidOrder(currency || (await getBaseCurrency()), date);
  // Exercise inventory with the tenant's real base currency and seeded accounts.
  const tracking = !currency;
  if (tracking) {
    Object.assign(sale.line_items[0], {
      variation_id: sale.id,
      name: 'Tracked variation ' + sale.id,
      sku: 'TRACK-' + sale.id,
    });
  }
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
    const mapped = await request(app.getHttpServer())
      .put(route + '/mappings')
      .set(authHeaders())
      .send({
        version: preview.body.version,
        customer_id: customerId,
        sales_account_id: sales.body.id,
        shipping_account_id: sales.body.id,
        fee_account_id: sales.body.id,
        confirm_non_inventory: !tracking,
        gateways: [
          {
            method: sale.payment_method,
            clearing_account_id: depositAccountId,
          },
        ],
        taxes: [{ rate_id: '7', tax_rate_id: taxRateId }],
      })
      .expect(200);

    if (tracking) {
      jest.spyOn(client, 'productsById').mockResolvedValue(new Map());
      await request(app.getHttpServer())
        .put(route + '/preferences')
        .set(authHeaders())
        .send({
          version: mapped.body.version,
          product_tracking_enabled: true,
          stock_sync_enabled: false,
        })
        .expect(200);
    }

    /**
     * Fetches the single order in the current preview, including its latest revision.
     */
    async function previewOrder() {
      const response = await post(route + '/preview', window).expect(200);
      const records = await recordsAfter(response);
      expect(records).toHaveLength(1);
      return records[0];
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
      // Provider references are case-sensitive even when the tenant's default collation is not.
      const reference = SalesChannelRecord.query(db)
        .select('id')
        .where({ id: record.id });
      expect(
        await reference
          .clone()
          .where(
            SalesChannelRecord.transactionIdExpression(),
            sale.transaction_id,
          ),
      ).toHaveLength(1);
      expect(
        await reference
          .clone()
          .where(
            SalesChannelRecord.transactionIdExpression(),
            sale.transaction_id.toUpperCase(),
          ),
      ).toHaveLength(0);
      // A webhook can introduce a duplicate while the original approval dialog is open.
      const duplicate = {
        ...sale,
        id: sale.id + 1,
        number: String(sale.id + 1),
      };
      reread.mockResolvedValueOnce(duplicate);
      await runSync({ orderId: String(duplicate.id), marker: 'd'.repeat(64) });
      const first = await recordPage({ page_size: 1 });
      const second = await recordPage({ page: 2, page_size: 1 });
      expect(first.pagination.total).toBe(2);
      expect(first.data[0].id).not.toBe(second.data[0].id);
      for (const order of [first.data[0], second.data[0]]) {
        expect(order.status).toBe('review');
        expect(order.issues).toContain(
          'Multiple orders share the same payment reference.',
        );
      }
      await post(path, approval).expect(409);
      expect(await SaleInvoice.query(db).where({ customerId })).toHaveLength(0);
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
    const restored = (await channelRecords())[0];
    expect(restored.status).toBe('ready');
    reread.mockResolvedValueOnce({ ...sale, status: 'cancelled' });
    await post(path, { ...approval, revision: restored.revision }).expect(409);
    expect(await SaleInvoice.query(db).where({ customerId })).toHaveLength(0);
    expect(await PaymentReceived.query(db).where({ customerId })).toHaveLength(
      0,
    );

    const refreshed = await previewOrder();
    const confirmed = { ...approval, revision: refreshed.revision };
    const scheduleCost = jest.spyOn(
      app.get(InventoryComputeCostService),
      'scheduleComputeItemCost',
    );
    // Simulate a failed collection after the invoice has been issued.
    const collect = jest
      .spyOn(CreatePaymentReceivedService.prototype, 'createPaymentReceived')
      .mockRejectedValueOnce(new ConflictException('Collection failed.'));
    await post(path, confirmed).expect(409);
    expect(collect).toHaveBeenCalledTimes(1);
    expect(scheduleCost).not.toHaveBeenCalled();
    collect.mockRestore();
    expect(await SaleInvoice.query(db).where({ customerId })).toHaveLength(0);
    expect(await PaymentReceived.query(db).where({ customerId })).toHaveLength(
      0,
    );
    expect(
      await SalesChannelRecord.query(db)
        .select('invoiceId', 'paymentId', 'paymentClaim')
        .findById(record.id),
    ).toEqual({ invoiceId: null, paymentId: null, paymentClaim: null });

    const [approved, concurrent] = await Promise.all([
      post(path, confirmed).expect(200),
      post(path, confirmed).expect(200),
    ]);
    const [posted] = await recordsAfter(approved);
    expect(posted).toMatchObject({
      status: 'posted',
      issues: [],
      invoiceId: expect.any(Number),
      paymentId: expect.any(Number),
    });
    expect(concurrent.body).toEqual(approved.body);
    const retry = await post(path, confirmed).expect(200);
    expect(scheduleCost).toHaveBeenCalledTimes(tracking ? 1 : 0);
    expect((await recordsAfter(retry))[0]).toMatchObject({
      status: 'posted',
      invoiceId: posted.invoiceId,
      paymentId: posted.paymentId,
    });

    const invoice = await SaleInvoice.query(db)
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
    const payments = await PaymentReceived.query(db)
      .where({ customerId })
      .select(
        'id',
        'currencyCode',
        'amount',
        'depositAccountId',
        'referenceNo',
      );
    const { channelId } = await SalesChannelRecord.query(db)
      .select('channelId')
      .findById(record.id);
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

    if (!currency && !cashOnDelivery) {
      await post(bulkAction, {
        action: 'exclude',
        records: [selectedOrder(posted)],
      }).expect(409);
      expect((await channelRecords())[0]).toEqual(posted);

      // Even unchanged document totals must not hide an edited payment allocation.
      const allocation = PaymentReceivedEntry.query(db).where({
        paymentReceiveId: posted.paymentId,
        invoiceId: posted.invoiceId,
      });
      try {
        await allocation.clone().patch({ paymentAmount: total - 1 });
        expect((await channelRecords())[0].issues).toContainEqual(
          expect.stringMatching(/linked invoice or payment/i),
        );
        const review = await recordPage({ status: 'review' });
        expect(review.data).toMatchObject([
          { id: posted.id, status: 'posted' },
        ]);
      } finally {
        await allocation.clone().patch({ paymentAmount: total });
      }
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
    expect(detail.body.entries[1].item_id).toBeNull();
    if (tracking) {
      const link = await SalesChannelProduct.query(db).findOne({
        channelId,
        productId: String(sale.line_items[0].variation_id),
      });
      expect(detail.body.entries[0]).toMatchObject({
        item_id: link.itemId,
        rate: 45,
        quantity: 2,
        sell_account_id: sales.body.id,
      });
      expect(await Item.query(db).findById(link.itemId)).toMatchObject({
        type: 'inventory',
        sellAccountId: sales.body.id,
        quantityOnHand: -2,
      });
      expect(
        await InventoryTransaction.query(db).where({ itemId: link.itemId }),
      ).toMatchObject([
        {
          transactionType: 'SaleInvoice',
          transactionId: posted.invoiceId,
          direction: 'OUT',
          quantity: 2,
        },
      ]);
      // Refunds still need the original product link after the store opts out.
      await request(app.getHttpServer())
        .put(route + '/preferences')
        .set(authHeaders())
        .send({
          version: (await state()).version,
          product_tracking_enabled: false,
          stock_sync_enabled: false,
        })
        .expect(200);
    } else {
      expect(detail.body.entries[0].item_id).toBeNull();
    }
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
    await PaymentReceived.query(db)
      .findById(posted.paymentId)
      .patch({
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
      await PaymentReceived.query(db)
        .findById(posted.paymentId)
        .patch({ referenceNo: paymentReference });
    }
    expect(await SaleInvoice.query(db).where({ customerId })).toHaveLength(1);
    expect(await PaymentReceived.query(db).where({ customerId })).toHaveLength(
      1,
    );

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
      const [open] = (await channelRecords())[0].refunds;
      expect(open.creditNoteId).toEqual(expect.any(Number));
      expect(open.refundPaymentId).toBeUndefined();
      // The native credit form submits net amounts without the imported tax fields.
      await request(app.getHttpServer())
        .put('/credit-notes/' + open.creditNoteId)
        .set(authHeaders())
        .send({
          customer_id: customerId,
          credit_note_date: open.date,
          open: true,
          note: 'Waiting for payment',
          entries: [
            {
              description: sale.line_items[0].name,
              sell_account_id: sales.body.id,
              quantity: 1,
              rate: 20,
            },
          ],
        })
        .expect(409);
      expect(
        await CreditNote.query(db).findById(open.creditNoteId),
      ).toMatchObject({
        amount: 22,
        refundedAmount: 0,
      });
      await runSync(change);
      expect((await channelRecords())[0].refunds[0]).toMatchObject({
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
      const pending = (await channelRecords())[0];
      expect(pending.issues).toContainEqual(expect.stringMatching(/pending/i));
      expect(await CreditNote.query(db).where({ customerId })).toHaveLength(0);
      expect(
        await SalesChannelRefund.query(db).where({ recordId: record.id }),
      ).toHaveLength(0);
      await post(path, {
        action: 'syncRefunds',
        revision: pending.revision,
        confirmed: true,
      }).expect(200);
    }
    await runSync(change);
    const afterPartial = (await channelRecords())[0];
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
    expect((await channelRecords())[0].refunds).toEqual(afterPartial.refunds);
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
    await SalesChannel.query(db)
      .where({ id: channelId })
      .patch({ syncCursor: Math.floor(Date.now() / 1000) - 900 });
    await runSync();
    const completed = (await channelRecords())[0];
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
      const credit = await CreditNote.query(db).findById(refund.creditNoteId);
      expect(credit).toMatchObject({
        customerId,
        amount: refund.amount,
        refundedAmount: refund.amount,
      });
      const returned = await RefundCreditNote.query(db).findById(
        refund.refundPaymentId,
      );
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
      await SalesChannelRefund.query(db).where({ recordId: record.id }),
    ).toHaveLength(2);
    expect(await CreditNote.query(db).where({ customerId })).toHaveLength(2);
    expect(await SaleInvoice.query(db).where({ customerId })).toHaveLength(1);
    expect(await PaymentReceived.query(db).where({ customerId })).toHaveLength(
      1,
    );

    if (tracking) {
      // The original invoice still controls stock reversal after tracking is disabled.
      reread.mockResolvedValue(fullyRefunded);
      details.mockResolvedValue([partial, rest]);
      const [current] = await channelRecords();
      const { itemId } = await SalesChannelProduct.query(db).findOne({
        channelId,
        productId: String(sale.line_items[0].variation_id),
      });
      await post(path, {
        channel_id: channelId,
        action: 'undo',
        confirmed: true,
        revision: current.revision,
      }).expect(200);
      expect(await Item.query(db).findById(itemId)).toMatchObject({
        quantityOnHand: 0,
      });
      expect(
        await InventoryTransaction.query(db).where({ itemId }),
      ).toHaveLength(0);
      expect(await CreditNote.query(db).where({ customerId })).toHaveLength(0);
    }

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
      const credited = (await channelRecords())[0];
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
      const reads = reread.mock.calls.length;
      await post(action, {
        ...confirmation,
        refund_id: 'gid://test/Refund/9007199254740993',
      }).expect(400);
      expect(reread).toHaveBeenCalledTimes(reads);
      await post(action, { ...confirmation, confirmed: false }).expect(400);
      await post(action, { ...confirmation, refund_date: '2000-01-01' }).expect(
        409,
      );
      await post(action, confirmation).expect(200);
      await post(action, confirmation).expect(200);
      await post(action, { ...confirmation, revision: ready.revision }).expect(
        409,
      );
      // Another operator may still be reviewing Undo for the previously unpaid credit.
      await post(action, {
        channel_id: channelId,
        action: 'undo',
        confirmed: true,
        revision: credited.revision,
      }).expect(409);
      const confirmedOrder = await previewOrder();
      const settled = confirmedOrder.refunds[0];
      expect(settled).toMatchObject({
        creditNoteId: creditId,
        refundPaymentId: expect.any(Number),
      });
      expect(
        await RefundCreditNote.query(db).where({
          creditNoteId: creditId,
        }),
      ).toHaveLength(1);
      await post(action, {
        channel_id: channelId,
        action: 'undo',
        confirmed: true,
        revision: confirmedOrder.revision,
      }).expect(200);
      expect(
        await RefundCreditNote.query(db).findById(settled.refundPaymentId),
      ).toBeUndefined();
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
  /**
   * Retains the default WooPayments flow for both currency fixtures.
   */
  (currency) => approveSale(currency),
);

/**
 * Exercises a paid Woo order without a processor reference, depositing into cash.
 */
async function approveCollectedCash() {
  await approveSale('LYD', true);
}
it(
  'posts a confirmed cash delivery once using a stable order reference',
  approveCollectedCash,
);

/**
 * Upgrade a populated copy of the old schema in private tables, never the tenant's live register.
 */
async function migrateSingleStore() {
  const tenant = await getTenantDb();
  const config = tenant.client.config;
  const prefix = 'test_' + randomBytes(5).toString('hex') + '_';
  const db = knex({
    ...config,
    /**
     * Keep both the original migrations and Objection models on the fixture tables.
     */
    wrapIdentifier(name, wrap, context) {
      const isolated =
        name === 'sales_channels' ||
        name === 'sales_channel_records' ||
        name === 'sales_channel_records_channel_id_foreign';
      return config.wrapIdentifier(
        isolated ? prefix + name : name,
        wrap,
        context,
      );
    },
  });
  try {
    await createChannels(db);
    await addCursor(db);
    const address = storeUrl + '/' + 'a'.repeat(950);
    const original = {
      provider: wooCommerceProvider.id,
      name: 'Original',
      storeUrl: address,
      credentials: 'encrypted-envelope',
      status: 'connected' as const,
      version: 9,
      syncCursor: 123,
      syncRevision: 4,
      mappings: '{"customerId":1}',
      previewId: randomUUID(),
    };
    const { id } = await SalesChannel.query(db).insert(original);
    const order = {
      channelId: id,
      orderId: '12',
      previewId: original.previewId,
      snapshot: '{}',
      invoiceId: 89,
      paymentId: 32,
    };
    await SalesChannelRecord.query(db).insert(order);
    await addStores(db);
    const hash = storeUrlHash(address + '/');
    expect(await SalesChannel.query(db).findById(id)).toMatchObject({
      ...original,
      id,
      storeUrlHash: hash,
    });
    expect(await SalesChannelRecord.query(db).first()).toMatchObject(order);
    await expect(
      SalesChannel.query(db).insert({ ...original, storeUrlHash: hash }),
    ).rejects.toMatchObject({ name: 'UniqueViolationError' });
    const other = address + 'b';
    await SalesChannel.query(db).insert({
      ...original,
      storeUrl: other,
      storeUrlHash: storeUrlHash(other),
    });
    await expect(restoreSingleStore(db)).rejects.toThrow();
    expect(await SalesChannel.query(db).resultSize()).toBe(2);
  } finally {
    await db.schema.dropTableIfExists(prefix + 'sales_channel_records');
    await db.schema.dropTableIfExists(prefix + 'sales_channels');
    await db.destroy();
  }
}
it(
  'migrates one long store URL without replacing its credentials, cursor or posted order',
  migrateSingleStore,
);

/** A queued connection ID cannot switch providers or authorize a remote read. */
it('ignores other providers during WooCommerce dispatch, order and stock sync', async () => {
  const db = await getTenantDb();
  const address = 'https://' + randomUUID() + '.example.test';
  const sku = 'Foreign-' + randomUUID();
  const stock = jest
    .spyOn(app.get(WooCommerceClient), 'syncStock')
    .mockResolvedValue('sku');
  const foreign = await SalesChannel.query(db).insert({
    name: 'Another provider',
    provider: channelProviderId('test-store'),
    storeUrl: address,
    storeUrlHash: storeUrlHash(address),
    credentials: 'unreadable-by-woocommerce',
    status: 'connected',
    stockSyncVersion: 1,
  });
  try {
    await Item.query(db).insert({
      type: 'inventory',
      active: true,
      sellable: true,
      code: sku,
      name: sku,
      quantityOnHand: 2,
    });
    const queue = app.get(WooCommerceSyncQueue);
    await runSync(undefined, DISPATCH_JOB);
    expect(queue.enqueueStore).not.toHaveBeenCalledWith(
      orgainzationId,
      foreign.id,
    );
    await runSync(undefined, SYNC_JOB, foreign.id);
    await runSync(undefined, STOCK_JOB, foreign.id);
    expect(stock).not.toHaveBeenCalled();
    expect(
      await SalesChannelStock.query(db).where({ channelId: foreign.id }),
    ).toEqual([]);
    expect(await SalesChannel.query(db).findById(foreign.id)).toMatchObject({
      syncCursor: null,
      lastSyncAt: null,
    });
  } finally {
    await SalesChannel.query(db).deleteById(foreign.id);
    await Item.query(db).where({ code: sku }).delete();
  }
});

/**
 * Exercise two real connection rows and accounting histories against independently simulated stores.
 */
async function multipleStores() {
  const db = await getTenantDb();
  const client = app.get(WooCommerceClient);
  const queue = app.get(WooCommerceSyncQueue);
  const enqueue = jest.mocked(queue.enqueueStore);
  const { create } = mockWebhooks();
  jest.spyOn(client, 'probe').mockResolvedValue(undefined);
  const otherUrl = 'https://' + randomUUID() + '.example.test';
  const initial = await state();
  if (initial.storeUrl) expect(initial.storeUrl).toBe(storeUrl);
  const sku = 'multi-' + randomUUID();

  /**
   * Connect or rotate exactly the store approved by the authenticated operator.
   */
  async function connect(
    url: string,
    version: number,
    channelId?: number,
  ): Promise<SalesChannelDto> {
    const grant = await beginAuthorization(version, url, channelId);
    await deliverKeys(grant.callback).expect(200);
    const result = await post(finish, grant.approval).expect(200);
    return snakeToCamel(result.body);
  }

  const first = await connect(storeUrl, initial.version, initial.id);
  try {
    const second = await connect(otherUrl, 0);
    const a = first.id;
    const b = second.id;
    expect(b).not.toBe(a);
    const empty = await recordPage({ channel_id: b });
    expect(empty.data).toEqual([]);
    expect(empty.pagination).toEqual({ page: 1, pageSize: 25, total: 0 });
    await getRecords().expect(409);
    await getRecords({ channel_id: 0 }).expect(400);
    await getRecords({ channel_id: 4294967295 }).expect(404);
    const list = await request(app.getHttpServer())
      .get(route + '/connections')
      .set(authHeaders())
      .expect(200);
    expect(list.body.authorization_available).toBe(true);
    expect(list.body.connections).toEqual(
      [first, second].map(
        /**
         * Require a minimal projection without registers, credentials or mappings.
         */
        ({ id, name, status, version, storeUrl, lastSyncAt }) => ({
          id,
          name,
          status,
          version,
          store_url: storeUrl,
          last_sync_at: lastSyncAt,
        }),
      ),
    );
    await request(app.getHttpServer())
      .get(route)
      .set(authHeaders())
      .expect(409);
    await request(app.getHttpServer())
      .get(route + '?channel_id=0')
      .set(authHeaders())
      .expect(400);
    await request(app.getHttpServer())
      .get(route + '?channel_id=4294967295')
      .set(authHeaders())
      .expect(404);
    await post(route + '/sync', {}).expect(409);
    await post(route + '/status', {
      version: first.version,
      status: 'paused',
    }).expect(409);
    await post(authorize, {
      version: 0,
      name: 'Duplicate',
      store_url: otherUrl.toUpperCase() + '///',
    }).expect(409);
    await post(authorize, {
      channel_id: a,
      version: first.version,
      name: 'Wrong',
      store_url: otherUrl,
    }).expect(409);
    const pending = await beginAuthorization(second.version, otherUrl, b);
    await deliverKeys(pending.callback).expect(200);

    enqueue.mockClear();
    await runSync(undefined, DISPATCH_JOB);
    expect(enqueue).toHaveBeenCalledWith(orgainzationId, a);
    expect(enqueue).toHaveBeenCalledWith(orgainzationId, b);
    const date = new Date().toISOString().slice(0, 10);
    const sale = paidOrder(first.currency, date);
    sale.customer_id = sale.id;
    sale.billing = { email: randomUUID() + '@example.com' };
    const other = {
      ...sale,
      customer_id: 0,
      transaction_id: 'ch_' + randomUUID(),
    };
    const orders = jest.spyOn(client, 'orders').mockImplementation(
      /**
       * Simulate one unavailable store during the first concurrent scan.
       */
      async (url) => {
        if (url === storeUrl) throw new Error('Unavailable');
        return [other];
      },
    );
    jest.spyOn(client, 'refunds').mockResolvedValue([]);
    jest.spyOn(client, 'order').mockImplementation(
      /**
       * Validate posting against the connection's own source.
       */
      async (url) => (url === storeUrl ? sale : other),
    );
    await Promise.all([
      expect(runSync(undefined, SYNC_JOB, a)).rejects.toThrow(
        'WooCommerce order sync failed.',
      ),
      runSync(undefined, SYNC_JOB, b),
    ]);
    expect((await channelRecords(b))[0].orderId).toBe(String(sale.id));
    expect((await state(a)).lastSyncAt).toBe(first.lastSyncAt);
    // Both stores encounter the same first-time buyer in concurrent previews.
    const tracking = await Promise.all([
      trackCustomers(a, first.version, true),
      trackCustomers(b, second.version, true),
    ]);
    orders.mockImplementation(
      /**
       * Simulate recovery with an identical WooCommerce order number.
       */
      async (url) => [url === storeUrl ? sale : other],
    );
    const window = { from_date: date, to_date: date };
    await Promise.all([
      post(route + '/preview', { ...window, channel_id: a }).expect(200),
      post(route + '/preview', { ...window, channel_id: b }).expect(200),
    ]);
    const taxRateId = await createTaxRate(10);
    const income = await post('/accounts', {
      accountType: 'income',
      name: 'Store income ' + randomUUID(),
      code: randomBytes(3).toString('hex').toUpperCase(),
    }).expect(201);
    const buyers = await Customer.query(db).where({
      email: sale.billing.email,
    });
    expect(buyers).toHaveLength(1);
    for (const { body: store } of tracking) {
      await request(app.getHttpServer())
        .put(route + '/mappings')
        .set(authHeaders())
        .send({
          channel_id: store.id,
          version: store.version,
          customer_id: await createCustomer(first.currency),
          sales_account_id: income.body.id,
          shipping_account_id: income.body.id,
          fee_account_id: income.body.id,
          confirm_non_inventory: true,
          gateways: [
            {
              method: sale.payment_method,
              clearing_account_id: await createBankAccount(),
            },
          ],
          taxes: [{ rate_id: '7', tax_rate_id: taxRateId }],
        })
        .expect(200);
    }
    await post(finish, pending.approval).expect(409);
    const north = await state(a);
    const south = await state(b);
    expect(north.mappings.customerId).not.toEqual(south.mappings.customerId);
    const northOrders = await channelRecords(a);
    const southOrders = await channelRecords(b);
    expect(northOrders).toHaveLength(1);
    expect(southOrders).toHaveLength(1);
    const [one] = northOrders;
    const [two] = southOrders;
    expect(one.transactionId).toBe(sale.transaction_id);
    expect(two.transactionId).toBe(other.transaction_id);
    expect(one.customerId).toBe(buyers[0].id);
    expect(two.customerId).toBe(buyers[0].id);
    expect(one.id).not.toBe(two.id);
    expect(one.orderId).toEqual(two.orderId);
    const path = route + '/records/' + one.id + '/action';
    const approval = {
      action: 'post',
      revision: one.revision,
      confirmed: true,
    };
    await post(path, { ...approval, channel_id: b }).expect(404);
    await post(bulkAction, {
      channel_id: b,
      action: 'exclude',
      records: [{ id: one.id, revision: one.revision }],
    }).expect(409);
    await post(path, { ...approval, channel_id: a }).expect(200);
    const transaction = other.transaction_id;
    other.transaction_id = sale.transaction_id;
    const repeat = await post(route + '/preview', {
      ...window,
      channel_id: b,
    }).expect(200);
    expect((await recordsAfter(repeat))[0].status).toBe('review');
    other.transaction_id = transaction;
    const refreshed = await post(route + '/preview', {
      ...window,
      channel_id: b,
    }).expect(200);
    const [reviewed] = await recordsAfter(refreshed);
    // Recheck the email for a guest even if WooCommerce reports the same modification time.
    other.billing = { email: randomUUID() + '@example.com' };
    await post(route + '/records/' + two.id + '/action', {
      ...approval,
      channel_id: b,
      revision: reviewed.revision,
    }).expect(409);
    other.billing = sale.billing;
    await post(route + '/records/' + two.id + '/action', {
      ...approval,
      channel_id: b,
      revision: reviewed.revision,
    }).expect(200);

    const refund: WooRefund = {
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
    jest.spyOn(client, 'refundsById').mockResolvedValue([refund]);
    sale.refunds = other.refunds = [{ id: refund.id, total: '-22' }];
    const [, , topic, url, secret] = create.mock.calls[2];
    const raw = JSON.stringify({ id: sale.id });
    enqueue.mockClear();
    await request(app.getHttpServer())
      .post(new URL(url).pathname.slice(4))
      .set(
        'X-WC-Webhook-Signature',
        createHmac('sha256', secret).update(raw).digest('base64'),
      )
      .set('X-WC-Webhook-Topic', topic)
      .set('X-WC-Webhook-ID', '23')
      .type('json')
      .send(raw)
      .expect(200);
    expect(enqueue).toHaveBeenCalledWith(
      orgainzationId,
      b,
      expect.objectContaining({ orderId: String(sale.id) }),
    );
    expect((await state(a)).ordersChanged).toBe(false);
    await runSync(enqueue.mock.calls[0][2], SYNC_JOB, b);
    expect((await channelRecords(a))[0].refunds).toBeUndefined();
    await post(route + '/sync', { channel_id: a }).expect(200);
    const posted = (await channelRecords(a))[0];
    const alsoPosted = (await channelRecords(b))[0];
    for (const record of [posted, alsoPosted]) {
      expect(
        await SaleInvoice.query(db).findById(record.invoiceId),
      ).toMatchObject({ customerId: buyers[0].id });
      expect(
        await PaymentReceived.query(db).findById(record.paymentId),
      ).toMatchObject({ customerId: buyers[0].id });
      expect(
        await CreditNote.query(db).findById(record.refunds[0].creditNoteId),
      ).toMatchObject({ customerId: buyers[0].id });
    }
    expect(posted.invoiceId).not.toBe(alsoPosted.invoiceId);
    expect(posted.paymentId).not.toBe(alsoPosted.paymentId);
    expect(posted.refunds[0].creditNoteId).toEqual(expect.any(Number));
    expect(alsoPosted.refunds[0].creditNoteId).toEqual(expect.any(Number));
    expect(posted.refunds[0].creditNoteId).not.toBe(
      alsoPosted.refunds[0].creditNoteId,
    );
    expect(posted.refunds[0].refundPaymentId).not.toBe(
      alsoPosted.refunds[0].refundPaymentId,
    );

    await insertStockItems(db, [
      {
        name: sku,
        code: sku,
        type: 'inventory',
        active: true,
        sellable: true,
        inventoryAccountId: 1007,
        quantityOnHand: 6,
      },
    ]);
    const stock = jest.spyOn(client, 'syncStock').mockResolvedValue('sku');
    await request(app.getHttpServer())
      .put(route + '/preferences')
      .set(authHeaders())
      .send({
        channel_id: b,
        version: south.version,
        stock_sync_enabled: true,
      })
      .expect(200);
    await Promise.all([
      runSync(undefined, STOCK_JOB, a),
      runSync(undefined, STOCK_JOB, b),
    ]);
    expect(stock).toHaveBeenCalledWith(
      otherUrl,
      expect.anything(),
      expect.objectContaining({ sku }),
      6,
      expect.any(Function),
    );
    expect(
      stock.mock.calls.every(
        /**
         * The other store has not opted into publishing.
         */
        ([address]) => address === otherUrl,
      ),
    ).toBe(true);
    await post(route + '/status', {
      channel_id: b,
      version: south.version + 1,
      status: 'paused',
    }).expect(200);
    enqueue.mockClear();
    await runSync(undefined, DISPATCH_JOB);
    expect(enqueue.mock.calls).toEqual([[orgainzationId, a]]);
    const disconnected = await post(route + '/status', {
      channel_id: b,
      version: south.version + 2,
      status: 'disconnected',
    }).expect(200);
    expect((await recordsAfter(disconnected))[0].invoiceId).toBe(
      alsoPosted.invoiceId,
    );
    expect((await state(a)).status).toBe('connected');
    await post(authorize, {
      version: 0,
      name: 'Duplicate',
      store_url: otherUrl,
    }).expect(409);
    const rotated = await connect(otherUrl, disconnected.body.version, b);
    expect(rotated.id).toBe(b);
    expect((await channelRecords(rotated.id))[0].refunds).toEqual(
      alsoPosted.refunds,
    );
    expect(rotated.mappings).toEqual({
      ...south.mappings,
      version: rotated.version,
    });

    // Bulk validation rolls back the deletion and must leave the order unchanged.
    const validation = await post('/payments-received/validate-bulk-delete', {
      ids: [alsoPosted.paymentId],
    }).expect(201);
    expect(validation.body.deletable_ids).toEqual([alsoPosted.paymentId]);
    expect((await channelRecords(b))[0].paymentId).toBe(alsoPosted.paymentId);

    await request(app.getHttpServer())
      .delete('/payments-received/' + alsoPosted.paymentId)
      .set(authHeaders())
      .expect(200);
    const [unpaid] = await channelRecords(b);
    expect(unpaid.paymentId).toBeUndefined();
    expect(unpaid.invoiceId).toBe(alsoPosted.invoiceId);

    await request(app.getHttpServer())
      .delete('/sale-invoices/' + alsoPosted.invoiceId)
      .set(authHeaders())
      .expect(200);
    const [unlinked] = await channelRecords(b);
    expect(unlinked.invoiceId).toBeUndefined();
    expect(unlinked.paymentId).toBeUndefined();
    expect(unlinked.status).toBe('posted');
    expect(unlinked.refunds).toEqual(alsoPosted.refunds);
    expect(unlinked.issues).toContainEqual(expect.stringMatching(/missing/i));
    expect(
      await SalesChannelRecord.query(db).findById(alsoPosted.id),
    ).toMatchObject({
      invoiceId: null,
      paymentId: null,
      paymentClaim: expect.any(String),
    });
    expect((await channelRecords(a))[0]).toEqual(posted);
  } finally {
    // Only the newly generated fixture is removed so legacy single-store tests stay repeatable.
    const created = await SalesChannel.query(db).findOne({
      storeUrl: otherUrl,
    });
    if (created) {
      const filter = { channelId: created.id };
      await SalesChannelRefund.query(db).where(filter).delete();
      await SalesChannelRecord.query(db).where(filter).delete();
      await SalesChannel.query(db).findById(created.id).delete();
    }
    await Item.query(db).where({ code: sku }).delete();
    await disconnectTestStore();
  }
}
it(
  'isolates matching orders, refunds, webhooks, inventory, approvals and retries across stores',
  multipleStores,
);
