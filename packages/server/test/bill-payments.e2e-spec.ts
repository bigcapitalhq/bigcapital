import request = require('supertest');
import { faker } from '@faker-js/faker';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import { randomUUID } from 'node:crypto';
import { TENANCY_DB_CONNECTION } from '../src/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

let vendorId;
let itemId;

const createBill = async (): Promise<number> => {
  const response = await request(app.getHttpServer())
    .post('/bills')
    .set('organization-id', orgainzationId)
    .set('Authorization', AuthorizationHeader)
    .send({
      vendorId: vendorId,
      billDate: '2023-01-01',
      dueDate: '2023-02-01',
      billNumber: faker.string.alphanumeric(10),
      branchId: 1,
      warehouseId: 1,
      open: true,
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
  return response.body.id;
};

const createBillPaymentRequest = (billId: number) => ({
  vendorId: vendorId,
  paymentAccountId: 1000,
  paymentDate: '2023-01-01',
  paymentNumber: faker.string.alphanumeric(10),
  branchId: 1,
  entries: [
    {
      billId: billId,
      paymentAmount: 1000,
    },
  ],
});

describe('Bill Payments (e2e)', () => {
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

  it('/bill-payments (POST)', async () => {
    const billId = await createBill();

    return request(app.getHttpServer())
      .post('/bill-payments')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillPaymentRequest(billId))
      .expect(201);
  });

  it('records a bill payment once when concurrent requests reuse a key', async () => {
    const billId = await createBill();
    const payment = {
      ...createBillPaymentRequest(billId),
      paymentNumber: undefined,
    };
    const key = randomUUID();
    const postPayment = (body: typeof payment) =>
      request(app.getHttpServer())
        .post('/bill-payments')
        .set('organization-id', orgainzationId)
        .set('Authorization', AuthorizationHeader)
        .set('Idempotency-Key', key)
        .send(body);

    const [created, replay] = await Promise.all([
      postPayment(payment).expect(201),
      postPayment(payment).expect(201),
    ]);
    expect(created.body.id).toBeDefined();
    expect(replay.body).toEqual(created.body);

    await postPayment({
      ...payment,
      entries: [{ billId, paymentAmount: 700 }],
    }).expect(409);

    const billPayments = await request(app.getHttpServer())
      .get(`/bills/${billId}/payment-transactions`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
    expect(billPayments.body).toHaveLength(1);
  });

  it('allows a new bill payment with the same key after 24 hours', async () => {
    const billId = await createBill();
    const payment = createBillPaymentRequest(billId);
    const key = randomUUID();
    const postPayment = (body: typeof payment) =>
      request(app.getHttpServer())
        .post('/bill-payments')
        .set('organization-id', orgainzationId)
        .set('Authorization', AuthorizationHeader)
        .set('Idempotency-Key', key)
        .send(body);

    const created = await postPayment(payment).expect(201);

    const cls = app.get(ClsService);
    const tenantKnex = app.get<() => Knex>(TENANCY_DB_CONNECTION);
    const setCompletionAge = (hours: number) =>
      cls.run(async () => {
        cls.set('organizationId', orgainzationId);
        await cls.resolveProxyProviders([TENANCY_DB_CONNECTION]);
        const knex = tenantKnex();
        const updated = await knex('idempotent_requests')
          .whereRaw(
            "JSON_UNQUOTE(JSON_EXTRACT(??, '$.body.payment_number')) = ?",
            ['response', payment.paymentNumber],
          )
          .update({
            completedAt: knex.raw(
              'TIMESTAMPADD(HOUR, ?, CURRENT_TIMESTAMP(3))',
              [-hours],
            ),
          });
        expect(updated).toBe(1);
      });

    await setCompletionAge(23);
    const replay = await postPayment(payment).expect(201);
    expect(replay.body).toEqual(created.body);

    await setCompletionAge(24);
    const nextPayment = {
      ...createBillPaymentRequest(billId),
      entries: [{ billId, paymentAmount: 700 }],
    };
    const renewed = await postPayment(nextPayment).expect(201);
    expect(renewed.body.id).not.toBe(created.body.id);

    const renewedReplay = await postPayment(nextPayment).expect(201);
    expect(renewedReplay.body).toEqual(renewed.body);
  });

  it('/bill-payments (GET)', () => {
    return request(app.getHttpServer())
      .get('/bill-payments')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/bill-payments/:id (GET)', async () => {
    const billId = await createBill();
    const response = await request(app.getHttpServer())
      .post('/bill-payments')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillPaymentRequest(billId));
    const billPaymentId = response.body.id;

    return request(app.getHttpServer())
      .get(`/bill-payments/${billPaymentId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/bill-payments/:id (PUT)', async () => {
    const billId = await createBill();
    const response = await request(app.getHttpServer())
      .post('/bill-payments')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillPaymentRequest(billId));
    const billPaymentId = response.body.id;

    return request(app.getHttpServer())
      .put(`/bill-payments/${billPaymentId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillPaymentRequest(billId))
      .expect(200);
  });

  it('/bill-payments/:id (DELETE)', async () => {
    const billId = await createBill();
    const response = await request(app.getHttpServer())
      .post('/bill-payments')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillPaymentRequest(billId));
    const billPaymentId = response.body.id;

    return request(app.getHttpServer())
      .delete(`/bill-payments/${billPaymentId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/bill-payments/:id/bills (GET)', async () => {
    const billId = await createBill();
    const response = await request(app.getHttpServer())
      .post('/bill-payments')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillPaymentRequest(billId));
    const billPaymentId = response.body.id;

    return request(app.getHttpServer())
      .get(`/bill-payments/${billPaymentId}/bills`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/bill-payments/new-page/entries (GET)', () => {
    return request(app.getHttpServer())
      .get('/bill-payments/new-page/entries')
      .query({ vendorId: vendorId })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/bill-payments/:id/edit-page (GET)', async () => {
    const billId = await createBill();
    const response = await request(app.getHttpServer())
      .post('/bill-payments')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createBillPaymentRequest(billId));
    const billPaymentId = response.body.id;

    return request(app.getHttpServer())
      .get(`/bill-payments/${billPaymentId}/edit-page`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });
});
