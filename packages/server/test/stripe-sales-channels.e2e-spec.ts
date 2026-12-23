import { BadGatewayException, ConflictException } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import request = require('supertest');
import { snakeToCamel } from '@/common/interceptors/serialize.interceptor';
import { StripeCheckoutClient } from '@/modules/EE/SalesChannels/Stripe/StripeCheckout.client';
import { stripeCheckoutFixture } from '@/modules/EE/SalesChannels/Stripe/StripeCheckout.fixture';
import { snapshotStripeCheckout } from '@/modules/EE/SalesChannels/Stripe/StripeCheckout.snapshot';
import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import type { SalesChannelDto } from '@/modules/SalesChannels/SalesChannel.dto';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { StripeInvoicePaymentReceiptRepository } from '@/modules/StripePayment/repositories/StripeInvoicePaymentReceipt.repository';
import { app } from './init-app-test';
import {
  authHeaders,
  createCustomer,
  fetchLegs,
  sumCredits,
  sumDebits,
} from './_utils/gl';
import { createBankAccount, getTenantDb, post } from './_utils/reconciliation';

const route = '/sales-channels/stripe';
const config = {
  SALES_CHANNELS_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  STRIPE_SALES_CHANNEL_POSTING_ENABLED: 'false',
};
const previous = { ...process.env };
Object.assign(process.env, config);
jest.retryTimes(0);

/** Restores the deployment settings after the isolated accounting run. */
afterAll(function restoreConfiguration() {
  for (const name of Object.keys(config)) {
    if (previous[name] === undefined) delete process.env[name];
    else process.env[name] = previous[name];
  }
  jest.restoreAllMocks();
});

/** Reads the register through the real authentication and serialization pipeline. */
async function channel() {
  const response = await request(app.getHttpServer())
    .get(route)
    .set(authHeaders())
    .expect(200);
  return snakeToCamel<SalesChannelDto>(response.body);
}

/** Exercises encrypted connections, invoice collisions and transactional posting without contacting Stripe. */
async function importCheckout() {
  jest
    .spyOn(app.get(EnterpriseLicenseService), 'hasAccess')
    .mockReturnValue(true);
  const client = app.get(StripeCheckoutClient);
  const account = 'acct_StripeSalesTest';
  const verify = jest.spyOn(client, 'verify').mockResolvedValue(account);
  const initial = await channel();
  expect(initial).toMatchObject({
    provider: 'stripe',
    configured: true,
    status: 'disconnected',
    canPost: false,
  });
  const secret = randomBytes(18).toString('hex');
  const restrictedKey = 'rk_live_' + secret;

  /** Submits a write-only Stripe key with the last reviewed configuration version. */
  function connect(version: number, key = restrictedKey) {
    return post(route + '/connect', { version, restricted_key: key });
  }
  const rejected = await connect(initial.version, 'sk_live_' + secret).expect(
    400,
  );
  expect(rejected.text).not.toContain(secret);
  expect(verify).not.toHaveBeenCalled();
  let version = initial.version;
  if (!initial.storeUrl) {
    const test = await connect(version, 'rk_test_' + secret).expect(200);
    expect(test.body.store_url).toMatch(/\/test$/);
    expect(test.body.can_post).toBe(false);
    version = test.body.version;
  }
  const connected = await connect(version).expect(200);
  try {
    expect(connected.text).not.toContain(secret);
    expect(connected.body.store_url).toBe(
      'https://dashboard.stripe.com/' + account,
    );
    await connect(version).expect(409);
    const db = await getTenantDb();
    const saved = await SalesChannel.query(db).findOne({ provider: 'stripe' });
    expect(saved.credentials).toMatch(/^v1:/);
    expect(saved.credentials).not.toContain(secret);
    expect(saved.externalShopId).toBe(account);
    verify.mockResolvedValueOnce('acct_Another');
    await connect(saved.version).expect(409);
    await connect(saved.version, 'rk_test_' + secret).expect(409);

    const { session, intent, charge, item } = stripeCheckoutFixture(
      initial.currency.toLowerCase(),
    );
    const suffix = randomBytes(32).toString('hex');
    session.id = 'cs_live_' + suffix;
    intent.id = charge.payment_intent = 'pi_' + suffix;
    const date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    charge.created = Date.parse(date + 'T12:00:00Z') / 1000;
    session.created = charge.created - 60;
    const scan = jest.spyOn(client, 'scan').mockImplementation(
      /** Rebuild the financial evidence from a mutable upstream fixture on every preview. */
      async (key, window, zone) => {
        expect(key).toBe(restrictedKey);
        return [snapshotStripeCheckout(session, [item], zone, window)];
      },
    );
    jest.spyOn(client, 'read').mockImplementation(
      /** Require the full external ID even when the database key is a digest. */
      async (key, id, zone) => {
        expect(key).toBe(restrictedKey);
        expect(id).toBe(session.id);
        return snapshotStripeCheckout(session, [item], zone);
      },
    );
    const window = { from_date: date, to_date: date };
    const paused = await post(route + '/status', {
      version: saved.version,
      status: 'paused',
    }).expect(200);
    await post(route + '/preview', window).expect(409);
    expect(scan).not.toHaveBeenCalled();
    const resumed = await post(route + '/status', {
      version: paused.body.version,
      status: 'connected',
    }).expect(200);

    /** Returns the only row in the latest successful preview. */
    async function preview() {
      const response = await post(route + '/preview', window).expect(200);
      const data = snakeToCamel<SalesChannelDto>(response.body);
      expect(data.records).toHaveLength(1);
      expect(response.text).not.toContain('buyer@example.org');
      return data.records[0];
    }
    const customerId = await createCustomer(initial.currency);
    const clearing = await createBankAccount();
    const sales = await post('/accounts', {
      accountType: 'income',
      name: 'Stripe ' + randomUUID(),
      code: randomBytes(3).toString('hex').toUpperCase(),
    }).expect(201);
    /** Saves the customer, non-inventory and bank clearing choices through the shared endpoint. */
    function mappings(method: string) {
      return request(app.getHttpServer())
        .put(route + '/mappings')
        .set(authHeaders())
        .send({
          version: resumed.body.version,
          customer_id: customerId,
          sales_account_id: sales.body.id,
          shipping_account_id: sales.body.id,
          fee_account_id: sales.body.id,
          confirm_non_inventory: true,
          gateways: [{ method, clearing_account_id: clearing }],
          taxes: [],
        });
    }
    await mappings('cod').expect(400);
    await mappings('stripe').expect(200);
    const record = await preview();
    expect(record).toMatchObject({
      status: 'ready',
      orderId: session.id,
      transactionId: intent.id,
      total: 110,
      date,
      issues: [],
    });
    const path = route + '/records/' + record.id + '/action';
    const approval = {
      action: 'post',
      confirmed: true,
      revision: record.revision,
    };
    await post(path, approval).expect(403);
    process.env.STRIPE_SALES_CHANNEL_POSTING_ENABLED = 'true';
    charge.disputed = true;
    await post(path, approval).expect(409);
    charge.disputed = false;
    scan.mockRejectedValueOnce(new BadGatewayException());
    await post(route + '/preview', window).expect(502);
    expect((await channel()).records).toEqual([record]);

    // An invoice webhook can win the claim after a successful preview.
    const receipts = 'stripe_invoice_payment_receipts';
    const webhook = {
      stripeEventId: 'evt_' + suffix,
      stripeCheckoutSessionId: session.id,
      stripePaymentIntentId: intent.id,
    };
    await db(receipts).insert(webhook);
    await post(path, approval).expect(409);
    const duplicate = await preview();
    expect(duplicate.status).toBe('review');
    expect(duplicate.issues).toContainEqual(
      expect.stringMatching(/already collected/i),
    );
    await db(receipts).where(webhook).delete();
    const refreshed = await preview();
    await post(path, approval).expect(409);
    approval.revision = refreshed.revision;

    // A failure after both native writes must roll back the receipt and every posting.
    const repository = app.get(StripeInvoicePaymentReceiptRepository);
    jest
      .spyOn(repository, 'linkPayment')
      .mockRejectedValueOnce(new ConflictException());
    await post(path, approval).expect(409);
    expect(
      await db(receipts).where({ stripeCheckoutSessionId: session.id }),
    ).toHaveLength(0);
    expect(await db('sales_invoices').where({ customerId })).toHaveLength(0);
    expect(await db('payment_receives').where({ customerId })).toHaveLength(0);

    const [first, concurrent] = await Promise.all([
      post(path, approval).expect(200),
      post(path, approval).expect(200),
    ]);
    const [posted] = snakeToCamel<SalesChannelDto>(first.body).records;
    expect(posted).toMatchObject({
      status: 'posted',
      invoiceId: expect.any(Number),
      paymentId: expect.any(Number),
      issues: [],
    });
    expect(snakeToCamel<SalesChannelDto>(concurrent.body).records[0]).toEqual(
      posted,
    );
    await post(path, approval).expect(200);
    expect(await db('sales_invoices').where({ customerId })).toHaveLength(1);
    expect(await db('payment_receives').where({ customerId })).toHaveLength(1);
    expect(
      await db(receipts).where({ stripeCheckoutSessionId: session.id }).first(),
    ).toMatchObject({
      stripePaymentIntentId: intent.id,
      paymentReceiveId: posted.paymentId,
    });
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
    expect((await preview()).issues).toEqual([]);
    charge.amount_refunded = 2000;
    const refunded = await preview();
    expect(refunded).toMatchObject({
      status: 'posted',
      invoiceId: posted.invoiceId,
      refundTotal: 20,
    });
    expect(refunded.issues).toContainEqual(expect.stringMatching(/refund/i));
  } finally {
    const state = await channel();
    await post(route + '/status', {
      version: state.version,
      status: 'disconnected',
    }).expect(200);
    const db = await getTenantDb();
    expect(
      await SalesChannel.query(db).findOne({ provider: 'stripe' }),
    ).toMatchObject({ status: 'disconnected', credentials: null });
  }
}

it(
  'imports one approved checkout, shares claims with invoice webhooks and flags subsequent refunds',
  importCheckout,
);
