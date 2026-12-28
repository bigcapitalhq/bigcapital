import request = require('supertest');
import { faker } from '@faker-js/faker';
import { omit } from 'lodash';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';
import { authHeaders, createVendor, getBaseCurrency } from './_utils/gl';
import { getTenantDb, post } from './_utils/reconciliation';

let vendorId;
let itemId;

const createBillRequest = () => ({
  vendorId: vendorId,
  billDate: '2023-01-01',
  dueDate: '2023-02-01',
  billNumber: faker.string.alphanumeric(10),
  referenceNo: 'REF-000201',
  branchId: 1,
  warehouseId: 1,
  entries: [
    {
      index: 1,
      itemId: itemId,
      quantity: 2,
      rate: 1000,
      description: 'Item description...',
    },
  ],
});

describe('Bills (e2e)', () => {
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
  });

  it('/bills (POST)', () => {
    return request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest())
      .expect(201);
  });

  // undefined leaves the key out of the JSON body; null is sent as-is.
  it.each([undefined, null, ''])(
    '/bills (POST) creates two bills with bill number %p',
    /**
     * Checks that bills without a number are saved and never clash.
     */
    async (billNumber) => {
      for (let i = 0; i < 2; i++) {
        const created = await post('/bills', {
          ...createBillRequest(),
          billNumber,
        }).expect(201);
        const bill = await request(app.getHttpServer())
          .get(`/bills/${created.body.id}`)
          .set(authHeaders())
          .expect(200);
        expect(bill.body.bill_number).toBeNull();
      }
    },
  );

  /** Checks that a bill number already used by another bill is rejected. */
  it('/bills (POST) rejects a duplicate bill number', async () => {
    const billNumber = faker.string.alphanumeric(10);
    await post('/bills', { ...createBillRequest(), billNumber }).expect(201);

    const response = await post('/bills', {
      ...createBillRequest(),
      billNumber,
    }).expect(400);
    expect(response.body.errors[0].type).toBe('BILL_NUMBER_EXISTS');
  });

  // JSON serialization omits undefined but sends an explicit null.
  const invalidDueDates = [undefined, null, '', '2023-02-30'];

  it.each(invalidDueDates)(
    'rejects creating an open bill with due date %p',
    /**
     * Checks that the API rejects an invalid due_date before posting.
     */
    async (dueDate) => {
      const { dueDate: _originalDate, ...bill } = createBillRequest();
      const response = await post('/bills', {
        ...bill,
        due_date: dueDate,
        open: true,
      }).expect(400);

      expect(response.body.message).toContainEqual(
        expect.objectContaining({ property: 'dueDate' }),
      );
    },
  );

  it.each(invalidDueDates)(
    'rejects editing a bill with due date %p',
    /**
     * A failed edit must preserve the original due date.
     */
    async (dueDate) => {
      const { dueDate: originalDate, ...bill } = createBillRequest();
      const created = await post('/bills', {
        ...bill,
        due_date: originalDate,
        open: true,
      }).expect(201);
      const path = `/bills/${created.body.id}`;
      const response = await request(app.getHttpServer())
        .put(path)
        .set(authHeaders())
        .send({ ...bill, due_date: dueDate, open: true })
        .expect(400);

      expect(response.body.message).toContainEqual(
        expect.objectContaining({ property: 'dueDate' }),
      );
      const saved = await request(app.getHttpServer())
        .get(path)
        .set(authHeaders())
        .expect(200);
      expect(saved.body.due_date).toBe(originalDate);
    },
  );

  /** Recreates a draft saved before due dates were required. */
  it('requires a due date before opening a legacy draft', async () => {
    const draft = await post('/bills', createBillRequest()).expect(201);
    const db = await getTenantDb();
    await db('bills').where({ id: draft.body.id }).update({ dueDate: null });

    const response = await request(app.getHttpServer())
      .patch(`/bills/${draft.body.id}/open`)
      .set(authHeaders())
      .expect(400);
    expect(response.body.errors[0].type).toBe('BILL_DUE_DATE_REQUIRED');
  });

  /** Checks the vendor and report totals before and after a partial payment. */
  it('counts the outstanding balance of a legacy undated bill once in A/P aging', async () => {
    const vendorId = await createVendor(await getBaseCurrency());
    const bill = await post('/bills', {
      ...createBillRequest(),
      vendorId,
      open: true,
      entries: [{ index: 1, itemId, quantity: 1, rate: 100 }],
    }).expect(201);
    const billId = bill.body.id;
    const db = await getTenantDb();
    await db('bills').where({ id: billId }).update({ dueDate: null });

    /**
     * Checks that only Current includes the unpaid amount.
     */
    const expectCurrentBalance = async (amount: number) => {
      const report = await request(app.getHttpServer())
        .get('/reports/payable-aging-summary')
        .query({ as_date: '2023-01-31', 'vendors_ids[]': vendorId })
        .set(authHeaders())
        .expect(200);
      const { vendors, total } = report.body.data;
      expect(vendors).toHaveLength(1);
      for (const row of [vendors[0], total]) {
        expect(row.current.amount).toBe(amount);
        expect(row.total.amount).toBe(amount);
        for (const period of row.aging) {
          expect(period.total.amount).toBe(0);
        }
      }
    };

    await expectCurrentBalance(100);
    await post('/bill-payments', {
      vendorId,
      paymentAccountId: 1000,
      paymentDate: '2023-01-15',
      paymentNumber: faker.string.alphanumeric(10),
      branchId: 1,
      entries: [{ billId, paymentAmount: 40 }],
    }).expect(201);
    await expectCurrentBalance(60);
  });

  it('/bills (POST) with a description-only line', async () => {
    const response = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...createBillRequest(),
        entries: [
          {
            index: 1,
            description: 'Office supplies',
            quantity: 1,
            rate: 100,
            costAccountId: 1019,
            taxRateId: '',
          },
        ],
      })
      .expect(201);

    const bill = await request(app.getHttpServer())
      .get(`/bills/${response.body.id}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(bill.body.entries[0].item_id).toBeNull();
    expect(bill.body.entries[0].cost_account_id).toBe(1019);
    expect(bill.body.entries[0].description).toBe('Office supplies');
  });

  it('/bills (POST) rejects a line without an item, description or account', async () => {
    await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...createBillRequest(),
        entries: [{ index: 1, quantity: 1, rate: 100 }],
      })
      .expect(400);
  });

  it('/bills (POST) rejects a line without a cost account when no item is selected', async () => {
    await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...createBillRequest(),
        entries: [
          {
            index: 1,
            description: 'Office supplies',
            quantity: 1,
            rate: 100,
          },
        ],
      })
      .expect(400);
  });

  it('/bills (POST) rejects an invalid cost account type', async () => {
    await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...createBillRequest(),
        entries: [
          {
            index: 1,
            description: 'Office supplies',
            quantity: 1,
            rate: 100,
            costAccountId: 1026,
          },
        ],
      })
      .expect(400);
  });

  it('/bills (GET)', () => {
    return request(app.getHttpServer())
      .get('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/bills/:id (GET)', async () => {
    const response = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest());
    const billId = response.body.id;

    return request(app.getHttpServer())
      .get(`/bills/${billId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/bills/:id (PUT)', async () => {
    const response = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest());
    const billId = response.body.id;

    return request(app.getHttpServer())
      .put(`/bills/${billId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest())
      .expect(200);
  });

  /** Checks that an empty bill number removes the saved one. */
  it('/bills/:id (PUT) clears the bill number when it is sent empty', async () => {
    const response = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest())
      .expect(201);
    const billId = response.body.id;

    await request(app.getHttpServer())
      .put(`/bills/${billId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ ...createBillRequest(), billNumber: '' })
      .expect(200);

    const bill = await request(app.getHttpServer())
      .get(`/bills/${billId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(bill.body.bill_number).toBeNull();
  });

  /** Checks that leaving out the bill number preserves the saved one. */
  it('/bills/:id (PUT) keeps the bill number when it is omitted', async () => {
    const createRequest = createBillRequest();
    const response = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createRequest)
      .expect(201);
    const billId = response.body.id;

    const editRequest = omit(createBillRequest(), ['billNumber']);

    await request(app.getHttpServer())
      .put(`/bills/${billId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(editRequest)
      .expect(200);

    const bill = await request(app.getHttpServer())
      .get(`/bills/${billId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(bill.body.bill_number).toBe(createRequest.billNumber);
  });

  it('/bills/:id (DELETE)', async () => {
    const response = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest());
    const billId = response.body.id;

    return request(app.getHttpServer())
      .delete(`/bills/${billId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/bills/:id/open (PATCH)', async () => {
    const response = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest());
    const billId = response.body.id;

    return request(app.getHttpServer())
      .patch(`/bills/${billId}/open`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/bills/:id/payment-transactions (GET)', async () => {
    const response = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest());
    const billId = response.body.id;

    return request(app.getHttpServer())
      .get(`/bills/${billId}/payment-transactions`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/bills/validate-bulk-delete (POST)', async () => {
    const response1 = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest());
    const billId1 = response1.body.id;

    const response2 = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest());
    const billId2 = response2.body.id;

    return request(app.getHttpServer())
      .post('/bills/validate-bulk-delete')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ids: [billId1, billId2],
      })
      .expect(200);
  });

  it('/bills/bulk-delete (POST)', async () => {
    const response1 = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest());
    const billId1 = response1.body.id;

    const response2 = await request(app.getHttpServer())
      .post('/bills')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillRequest());
    const billId2 = response2.body.id;

    return request(app.getHttpServer())
      .post('/bills/bulk-delete')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ids: [billId1, billId2],
      })
      .expect(200);
  });
});
