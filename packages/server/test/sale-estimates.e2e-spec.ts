import request = require('supertest');
import { faker } from '@faker-js/faker';
import { getQueueToken } from '@nestjs/bullmq';
import { Job, type Queue } from 'bullmq';
import { MailTenancy } from '@/modules/MailTenancy/MailTenancy.service';
import { SendSaleEstimateMailProcess } from '@/modules/SaleEstimates/processes/SendSaleEstimateMail.process';
import { SendSaleEstimateMailQueue } from '@/modules/SaleEstimates/types/SaleEstimates.types';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

let customerId;
let itemId;

const makeEstimateRequest = ({ ...props } = {}) => ({
  customerId: customerId,
  estimateDate: '2022-02-02',
  expirationDate: '2022-03-02',
  delivered: false,
  estimateNumber: faker.string.uuid(),
  discount: 100,
  discountType: 'amount',
  branchId: 1,
  entries: [
    {
      index: 1,
      itemId: itemId,
      quantity: 3,
      rate: 1000,
      description: "It's description here.",
    },
  ],
  ...props,
});

describe('Sale Estimates (e2e)', () => {
  beforeAll(async () => {
    const customer = await request(app.getHttpServer())
      .post('/customers')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send({
        displayName: `Estimate customer ${faker.string.uuid()}`,
        customerType: 'business',
        currencyCode: 'USD',
      });

    customerId = customer.body.id;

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
    itemId = item.body.id;
  });

  it('/sale-estimates (POST)', async () => {
    return request(app.getHttpServer())
      .post('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send(makeEstimateRequest())
      .expect(201);
  });

  it('/sale-estimates (POST) with a description-only line', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send(
        makeEstimateRequest({
          entries: [
            {
              index: 1,
              description: 'Consulting services',
              quantity: 1,
              rate: 1000,
              sellAccountId: 1026,
            },
          ],
        }),
      )
      .expect(201);

    const estimate = await request(app.getHttpServer())
      .get(`/sale-estimates/${response.body.id}`)
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .expect(200);

    expect(estimate.body.entries[0].item_id).toBeNull();
    expect(estimate.body.entries[0].sell_account_id).toBe(1026);
  });

  it('/sale-estimates (POST) applies amount-type line discounts to totals', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send(
        makeEstimateRequest({
          discount: 0,
          entries: [
            {
              index: 1,
              itemId: itemId,
              quantity: 2,
              rate: 1000,
              discount: 100,
              discountType: 'amount',
              description: 'Item description...',
            },
          ],
        }),
      )
      .expect(201);

    const estimateId = response.body.id;

    const estimate = await request(app.getHttpServer())
      .get(`/sale-estimates/${estimateId}`)
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .expect(200);

    expect(Number(estimate.body.subtotal)).toBe(1900);
    expect(Number(estimate.body.total)).toBe(1900);
  });

  it('/sale-estimates (POST) should reject expiration date before estimate date', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send(
        makeEstimateRequest({
          estimateDate: '2022-02-02',
          expirationDate: '2022-01-01',
        }),
      )
      .expect(400);

    expect(response.body.errors[0].type).toBe(
      'SALE_ESTIMATE_EXPIRATION_DATE_INVALID',
    );
  });

  it('/sale-estimates (DELETE)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send(makeEstimateRequest());

    const estimateId = response.body.id;

    return request(app.getHttpServer())
      .delete(`/sale-estimates/${estimateId}`)
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .expect(200);
  });

  it('/sale-estimates/state (GET)', async () => {
    return request(app.getHttpServer())
      .get('/sale-estimates/state')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .expect(200);
  });

  it('/sale-estimates/:id (GET)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send(makeEstimateRequest());

    const estimateId = response.body.id;

    return request(app.getHttpServer())
      .get(`/sale-estimates/${estimateId}`)
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .expect(200);
  });

  it('/sale-estimates/:id/approve (PUT)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send({ ...makeEstimateRequest(), delivered: true });

    const estimateId = response.body.id;

    return request(app.getHttpServer())
      .put(`/sale-estimates/${estimateId}/approve`)
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .expect(200);
  });

  it('/sale-estimates/:id/reject (PUT)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send({ ...makeEstimateRequest(), delivered: true });

    const estimateId = response.body.id;

    return request(app.getHttpServer())
      .put(`/sale-estimates/${estimateId}/reject`)
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .expect(200);
  });

  it('/sale-estimates (GET)', async () => {
    return request(app.getHttpServer())
      .get('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .expect(200);
  });

  it('/sale-estimates/:id/mail (GET)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send(makeEstimateRequest());

    return request(app.getHttpServer())
      .get(`/sale-estimates/${response.body.id}/mail`)
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .expect(200);
  });

  /** Exercise the registered mail worker without sending outside the test application. */
  it('/sale-estimates/:id/mail (POST) delivers the draft only when sent', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-estimates')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send(makeEstimateRequest())
      .expect(201);
    const { id, estimate_number } = response.body;
    expect(id).toEqual(expect.any(Number));
    expect(estimate_number).toEqual(expect.any(String));

    /** Check the committed estimate separately from the mail request. */
    async function readEstimate() {
      const result = await request(app.getHttpServer())
        .get(`/sale-estimates/${id}`)
        .set('Authorization', AuthorizationHeader)
        .set('organization-id', orgainzationId)
        .expect(200);
      return result.body;
    }

    const queue = app.get<Queue>(getQueueToken(SendSaleEstimateMailQueue));
    const enqueue = jest.spyOn(queue, 'add').mockResolvedValue(undefined);
    const send = jest.spyOn(app.get(MailTenancy), 'send').mockResolvedValue();
    try {
      await request(app.getHttpServer())
        .post(`/sale-estimates/${id}/mail`)
        .set('organization-id', orgainzationId)
        .set('Authorization', AuthorizationHeader)
        .send({
          from: ['office@example.test'],
          to: ['customer@example.test'],
          subject: 'Your estimate',
          message: 'Please review the estimate.',
          attach_estimate: false,
        })
        .expect(200);
      expect(enqueue).toHaveBeenCalledTimes(1);
      expect(send).not.toHaveBeenCalled();
      expect((await readEstimate()).is_delivered).toBe(false);

      const [name, data] = enqueue.mock.calls[0];
      const worker = await app.resolve(SendSaleEstimateMailProcess);
      await worker.process(new Job(queue, name, data));
      expect(send).toHaveBeenCalledWith(expect.anything(), []);
      expect(await readEstimate()).toMatchObject({
        is_delivered: true,
        is_approved: false,
        is_rejected: false,
      });
    } finally {
      enqueue.mockRestore();
      send.mockRestore();
    }
  });
});
