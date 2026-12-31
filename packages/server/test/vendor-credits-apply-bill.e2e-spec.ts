import request = require('supertest');
import { faker } from '@faker-js/faker';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';
import { authHeaders } from './_utils/gl';

let vendorId;
let itemId;
let vendorCreditId;
let billId;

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

const createBillRequest = () => ({
  vendorId,
  billDate: '2025-01-01',
  dueDate: '2025-02-01',
  billNumber: faker.string.alphanumeric(10),
  referenceNo: 'REF-000201',
  branchId: 1,
  warehouseId: 1,
  entries: [
    {
      index: 1,
      itemId,
      quantity: 1,
      rate: 1000,
      description: "It's description here.",
    },
  ],
});

/** Creates a vendor credit for the given line rate, optionally opened on save. */
async function createVendorCredit(open: boolean, rate = 1000): Promise<number> {
  const base = createVendorCreditRequest();
  const res = await request(app.getHttpServer())
    .post('/vendor-credits')
    .set(authHeaders())
    .send({
      ...base,
      open,
      entries: [{ ...base.entries[0], rate }],
    })
    .expect(201);

  return res.body.id;
}

/** Creates a bill for the full line amount and opens it so credit can be applied. */
async function createOpenBill(): Promise<number> {
  const api = request(app.getHttpServer());
  const res = await api
    .post('/bills')
    .set(authHeaders())
    .send(createBillRequest())
    .expect(201);
  await api.patch(`/bills/${res.body.id}/open`).set(authHeaders()).expect(200);

  return res.body.id;
}

describe('Vendor Credits Apply Bills (e2e)', () => {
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

    const vendorCredit = await request(app.getHttpServer())
      .post('/vendor-credits')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ ...createVendorCreditRequest(), open: true })
      .expect(201);
    vendorCreditId = vendorCredit.body.id;

    const bill = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest())
      .expect(201);
    billId = bill.body.id;

    await request(app.getHttpServer())
      .patch(`/bills/${billId}/open`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/vendor-credits/:vendorCreditId/bills-to-apply (GET)', () => {
    return request(app.getHttpServer())
      .get(`/vendor-credits/${vendorCreditId}/bills-to-apply`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/vendor-credits/:vendorCreditId/applied-bills (GET)', () => {
    return request(app.getHttpServer())
      .get(`/vendor-credits/${vendorCreditId}/applied-bills`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('increments the bill credited amount and vendor credit invoiced amount once applied', async () => {
    await request(app.getHttpServer())
      .post(`/vendor-credits/${vendorCreditId}/apply-to-bills`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ entries: [{ billId, amount: 400 }] })
      .expect(201);

    const vendorCredit = await request(app.getHttpServer())
      .get(`/vendor-credits/${vendorCreditId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(Number(vendorCredit.body.invoiced_amount)).toBe(400);
    expect(Number(vendorCredit.body.credits_remaining)).toBe(600);

    const bill = await request(app.getHttpServer())
      .get(`/bills/${billId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(Number(bill.body.credited_amount)).toBe(400);
    expect(Number(bill.body.due_amount)).toBe(600);
  });

  it('reverts the synced amounts once the applied bill is deleted', async () => {
    const appliedBills = await request(app.getHttpServer())
      .get(`/vendor-credits/${vendorCreditId}/applied-bills`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    const appliedBillId = appliedBills.body[0].id;

    await request(app.getHttpServer())
      .delete(`/vendor-credits/applied-bills/${appliedBillId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    const vendorCredit = await request(app.getHttpServer())
      .get(`/vendor-credits/${vendorCreditId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(Number(vendorCredit.body.invoiced_amount)).toBe(0);
    expect(Number(vendorCredit.body.credits_remaining)).toBe(1000);

    const bill = await request(app.getHttpServer())
      .get(`/bills/${billId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(Number(bill.body.credited_amount)).toBe(0);
    expect(Number(bill.body.due_amount)).toBe(1000);
  });

  /** Submits the same application before and after opening the vendor credit. */
  it('only reduces the bill balance when a published vendor credit is applied', async () => {
    const api = request(app.getHttpServer());
    const creditPath = `/vendor-credits/${await createVendorCredit(false)}`;
    const targetBillId = await createOpenBill();

    /** Applies a partial vendor credit to the opened bill. */
    const applyCredit = () =>
      api
        .post(`${creditPath}/apply-to-bills`)
        .set(authHeaders())
        .send({ entries: [{ billId: targetBillId, amount: 400 }] });

    /** Reads the saved bill totals after each application attempt. */
    const getBill = () =>
      api.get(`/bills/${targetBillId}`).set(authHeaders()).expect(200);

    /** Reads the saved vendor credit totals after each application attempt. */
    const getCredit = () => api.get(creditPath).set(authHeaders()).expect(200);

    const rejected = await applyCredit().expect(400);
    expect(rejected.body.errors[0].type).toBe('VENDOR_CREDIT_NOT_PUBLISHED');
    await api
      .get(`${creditPath}/applied-bills`)
      .set(authHeaders())
      .expect(200, []);
    const unchangedCredit = await getCredit();
    expect(Number(unchangedCredit.body.invoiced_amount)).toBe(0);
    expect(Number(unchangedCredit.body.credits_remaining)).toBe(1000);
    const unchangedBill = await getBill();
    expect(Number(unchangedBill.body.credited_amount)).toBe(0);
    expect(Number(unchangedBill.body.due_amount)).toBe(1000);

    await api.put(`${creditPath}/open`).set(authHeaders()).expect(200);
    await applyCredit().expect(201);
    const credited = await getBill();
    expect(Number(credited.body.credited_amount)).toBe(400);
    expect(Number(credited.body.due_amount)).toBe(600);
    const credit = await getCredit();
    expect(Number(credit.body.invoiced_amount)).toBe(400);
    expect(Number(credit.body.credits_remaining)).toBe(600);
  });

  /** Ensures the draft check wins even when the amount exceeds the remaining credit. */
  it('rejects a draft vendor credit as not published when the amount exceeds its credit', async () => {
    const api = request(app.getHttpServer());
    const creditPath = `/vendor-credits/${await createVendorCredit(false, 300)}`;
    const targetBillId = await createOpenBill();

    const rejected = await api
      .post(`${creditPath}/apply-to-bills`)
      .set(authHeaders())
      .send({ entries: [{ billId: targetBillId, amount: 400 }] })
      .expect(400);

    expect(rejected.body.errors[0].type).toBe('VENDOR_CREDIT_NOT_PUBLISHED');
    await api
      .get(`${creditPath}/applied-bills`)
      .set(authHeaders())
      .expect(200, []);
  });

  /** Keeps the remaining-credit guard in place for published vendor credits. */
  it('rejects applying more than the remaining credit of a published vendor credit', async () => {
    const api = request(app.getHttpServer());
    const creditPath = `/vendor-credits/${await createVendorCredit(true, 300)}`;
    const openBillId = await createOpenBill();

    const rejected = await api
      .post(`${creditPath}/apply-to-bills`)
      .set(authHeaders())
      .send({ entries: [{ billId: openBillId, amount: 400 }] })
      .expect(400);

    expect(rejected.body.errors[0].type).toBe(
      'VENDOR_CREDIT_HAS_NO_REMAINING_AMOUNT',
    );
    await api
      .get(`${creditPath}/applied-bills`)
      .set(authHeaders())
      .expect(200, []);
    const bill = await api
      .get(`/bills/${openBillId}`)
      .set(authHeaders())
      .expect(200);
    expect(Number(bill.body.due_amount)).toBe(1000);
  });
});
