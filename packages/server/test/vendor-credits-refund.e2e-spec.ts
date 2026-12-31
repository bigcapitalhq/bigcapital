import request = require('supertest');
import { faker } from '@faker-js/faker';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';
import { authHeaders } from './_utils/gl';

let vendorId;
let itemId;
let vendorCreditId;
let depositAccountId;

const createVendorCreditRequest = () => ({
  vendorId,
  exchangeRate: 1,
  vendorCreditNumber: faker.string.uuid(),
  vendorCreditDate: '2025-01-01',
  entries: [
    {
      index: 1,
      itemId,
      quantity: 1,
      rate: 1000,
      description: "It's description here.",
    },
  ],
  branchId: 1,
  warehouseId: 1,
});

const findDepositAccount = (accounts) => {
  for (const account of accounts) {
    if (account.account_type === 'bank' || account.account_type === 'cash') {
      return account;
    }
    if (account.children) {
      const foundAccount = findDepositAccount(account.children);
      if (foundAccount) return foundAccount;
    }
  }
  return null;
};

/** Creates a vendor credit for the full line amount, optionally opened on save. */
async function createVendorCredit(open: boolean): Promise<number> {
  const res = await request(app.getHttpServer())
    .post('/vendor-credits')
    .set(authHeaders())
    .send({ ...createVendorCreditRequest(), open })
    .expect(201);

  return res.body.id;
}

describe('Vendor Credits Refund (e2e)', () => {
  beforeAll(async () => {
    await request(app.getHttpServer())
      .put('/transactions-locking/cancel-lock')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ reason: 'Cancel lock for e2e test' });

    const vendor = await request(app.getHttpServer())
      .post('/vendors')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ displayName: 'Test Vendor' });
    vendorId = vendor.body.id;

    const item = await request(app.getHttpServer())
      .post('/items')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        name: `${faker.commerce.productName()} ${Date.now()}-${faker.string.alphanumeric({ length: 4 })}`,
        type: 'service',
        sellable: true,
        purchasable: true,
        sellAccountId: 1026,
        costAccountId: 1019,
        costPrice: 100,
        sellPrice: 100,
      });
    itemId = parseInt(item.body.id, 10);

    const accounts = await request(app.getHttpServer())
      .get('/accounts')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    const depositAccount = findDepositAccount(accounts.body.accounts);
    depositAccountId = depositAccount.id;

    const vendorCredit = await request(app.getHttpServer())
      .post('/vendor-credits')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ ...createVendorCreditRequest(), open: true })
      .expect(201);
    vendorCreditId = vendorCredit.body.id;
  });

  it('/vendor-credits/:vendorCreditId/refund (GET)', () => {
    return request(app.getHttpServer())
      .get(`/vendor-credits/${vendorCreditId}/refund`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('increments the vendor credit refunded amount once the refund is created', async () => {
    await request(app.getHttpServer())
      .post(`/vendor-credits/${vendorCreditId}/refund`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        amount: 400,
        depositAccountId,
        description: 'Refund partial amount',
        date: '2025-01-01',
      })
      .expect(201);

    const vendorCredit = await request(app.getHttpServer())
      .get(`/vendor-credits/${vendorCreditId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(Number(vendorCredit.body.refunded_amount)).toBe(400);
    expect(Number(vendorCredit.body.credits_remaining)).toBe(600);
  });

  it('decrements the vendor credit refunded amount once the refund is deleted', async () => {
    const refunds = await request(app.getHttpServer())
      .get(`/vendor-credits/${vendorCreditId}/refund`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    const refundCreditId = refunds.body[0].id;

    await request(app.getHttpServer())
      .delete(`/vendor-credits/refunds/${refundCreditId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    const vendorCredit = await request(app.getHttpServer())
      .get(`/vendor-credits/${vendorCreditId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(Number(vendorCredit.body.refunded_amount)).toBe(0);
    expect(Number(vendorCredit.body.credits_remaining)).toBe(1000);
  });

  /** Submits the same refund before and after opening the vendor credit. */
  it('only refunds a vendor credit once it is published', async () => {
    const api = request(app.getHttpServer());
    const creditPath = `/vendor-credits/${await createVendorCredit(false)}`;

    /** Refunds a partial amount of the vendor credit to the deposit account. */
    const refundCredit = () =>
      api
        .post(`${creditPath}/refund`)
        .set(authHeaders())
        .send({ amount: 400, depositAccountId, date: '2025-01-01' });

    /** Reads the saved vendor credit totals after each refund attempt. */
    const getCredit = () => api.get(creditPath).set(authHeaders()).expect(200);

    const rejected = await refundCredit().expect(400);
    expect(rejected.body.errors[0].type).toBe('VENDOR_CREDIT_NOT_PUBLISHED');
    await api.get(`${creditPath}/refund`).set(authHeaders()).expect(200, []);
    const unchanged = await getCredit();
    expect(Number(unchanged.body.refunded_amount)).toBe(0);
    expect(Number(unchanged.body.credits_remaining)).toBe(1000);

    await api.put(`${creditPath}/open`).set(authHeaders()).expect(200);
    await refundCredit().expect(201);
    const refunded = await getCredit();
    expect(Number(refunded.body.refunded_amount)).toBe(400);
    expect(Number(refunded.body.credits_remaining)).toBe(600);
  });

  /** Ensures the draft check wins even when the amount exceeds the remaining credit. */
  it('rejects a draft vendor credit refund as not published when the amount exceeds its credit', async () => {
    const api = request(app.getHttpServer());
    const creditPath = `/vendor-credits/${await createVendorCredit(false)}`;

    const rejected = await api
      .post(`${creditPath}/refund`)
      .set(authHeaders())
      .send({ amount: 1500, depositAccountId, date: '2025-01-01' })
      .expect(400);

    expect(rejected.body.errors[0].type).toBe('VENDOR_CREDIT_NOT_PUBLISHED');
    await api.get(`${creditPath}/refund`).set(authHeaders()).expect(200, []);
  });

  /** Keeps the remaining-credit guard in place for published vendor credits. */
  it('rejects refunding more than the remaining credit of a published vendor credit', async () => {
    const api = request(app.getHttpServer());
    const creditPath = `/vendor-credits/${await createVendorCredit(true)}`;

    const rejected = await api
      .post(`${creditPath}/refund`)
      .set(authHeaders())
      .send({ amount: 1500, depositAccountId, date: '2025-01-01' })
      .expect(400);

    expect(rejected.body.errors[0].type).toBe(
      'VENDOR_CREDIT_HAS_NO_CREDITS_REMAINING',
    );
    await api.get(`${creditPath}/refund`).set(authHeaders()).expect(200, []);
    const credit = await api.get(creditPath).set(authHeaders()).expect(200);
    expect(Number(credit.body.refunded_amount)).toBe(0);
    expect(Number(credit.body.credits_remaining)).toBe(1000);
  });
});
