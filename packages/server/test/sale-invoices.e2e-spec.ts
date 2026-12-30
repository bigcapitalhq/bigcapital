import request = require('supertest');
import { faker } from '@faker-js/faker';
import { ChromiumlyTenancy } from '@/modules/ChromiumlyTenancy/ChromiumlyTenancy.service';
import { authHeaders } from './_utils/gl';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

let customerId;
let itemId;

const requestSaleInvoiceBody = (overrides: Record<string, any> = {}) => ({
  customerId: customerId,
  invoiceDate: '2023-01-01',
  dueDate: '2023-02-01',
  invoiceNo: faker.string.uuid(),
  referenceNo: 'REF-000201',
  delivered: true,
  discountType: 'percentage',
  discount: 10,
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
  ...overrides,
});

/**
 * Retrieves the sale invoices ids that match the given filter roles.
 */
async function getInvoiceIdsByFilterRoles(
  filterRoles: Record<string, any>[],
): Promise<number[]> {
  const response = await request(app.getHttpServer())
    .get('/sale-invoices')
    .query({ stringified_filter_roles: JSON.stringify(filterRoles) })
    .set('organization-id', orgainzationId)
    .set('Authorization', AuthorizationHeader)
    .expect(200);

  return response.body.data.map((invoice: { id: number }) => invoice.id);
}

describe('Sale Invoices (e2e)', () => {
  beforeAll(async () => {
    await request(app.getHttpServer())
      .put('/transactions-locking/cancel-lock')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ reason: 'Cancel lock for e2e test' });

    const customer = await request(app.getHttpServer())
      .post('/customers')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        displayName: 'Test Customer',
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

  it('/sale-invoices (POST)', () => {
    return request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody())
      .expect(201);
  });

  /** Verify the download name derived from the persisted invoice number. */
  it('serves a PDF for an Arabic invoice number', async () => {
    const invoiceNo = `فاتورة-${faker.string.alphanumeric(8)}`;
    const invoice = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set(authHeaders())
      .send(requestSaleInvoiceBody({ invoiceNo }))
      .expect(201);
    const render = jest
      .spyOn(ChromiumlyTenancy.prototype, 'convertHtmlContent')
      .mockResolvedValue(Buffer.from('%PDF-1.4'));
    try {
      const response = await request(app.getHttpServer())
        .get(`/sale-invoices/${invoice.body.id}`)
        .set(authHeaders())
        .set('Accept', 'application/pdf')
        .expect(200)
        .expect('Content-Type', 'application/pdf');
      expect(response.headers['content-disposition']).toContain(
        `filename*=UTF-8''Invoice-${encodeURIComponent(invoiceNo)}.pdf`,
      );
    } finally {
      render.mockRestore();
    }
  });

  it('/sale-invoices (POST) with a description-only line', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(
        requestSaleInvoiceBody({
          entries: [
            {
              index: 1,
              description: 'Consulting services',
              quantity: 1,
              rate: 100,
              sellAccountId: 1026,
            },
          ],
        }),
      )
      .expect(201);

    const invoice = await request(app.getHttpServer())
      .get(`/sale-invoices/${response.body.id}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(invoice.body.entries[0].item_id).toBeNull();
    expect(invoice.body.entries[0].sell_account_id).toBe(1026);
    expect(invoice.body.entries[0].description).toBe('Consulting services');
  });

  it('/sale-invoices (POST) rejects a line without an item, description or account', async () => {
    await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(
        requestSaleInvoiceBody({
          entries: [{ index: 1, quantity: 1, rate: 100 }],
        }),
      )
      .expect(400);
  });

  it('/sale-invoices (POST) rejects a line without an account when no item is selected', async () => {
    await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(
        requestSaleInvoiceBody({
          entries: [
            {
              index: 1,
              description: 'Consulting services',
              quantity: 1,
              rate: 100,
            },
          ],
        }),
      )
      .expect(400);
  });

  it('/sale-invoices (POST) rejects a line without a description when no item is selected', async () => {
    await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(
        requestSaleInvoiceBody({
          entries: [
            {
              index: 1,
              quantity: 1,
              rate: 100,
              sellAccountId: 1026,
            },
          ],
        }),
      )
      .expect(400);
  });

  it('/sale-invoices (POST) rejects an invalid sell account type', async () => {
    await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(
        requestSaleInvoiceBody({
          entries: [
            {
              index: 1,
              description: 'Consulting services',
              quantity: 1,
              rate: 100,
              sellAccountId: 1019,
            },
          ],
        }),
      )
      .expect(400);
  });

  it('/sale-invoices/:id (DELETE)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody());

    return request(app.getHttpServer())
      .delete(`/sale-invoices/${response.body.id}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/sale-invoices/:id (PUT)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody());

    return request(app.getHttpServer())
      .put(`/sale-invoices/${response.body.id}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody())
      .expect(200);
  });

  // it('/sale-invoices (GET)', async () => {
  //   await request(app.getHttpServer())
  //     .post('/sale-invoices')
  //     .set('organization-id', orgainzationId)
  //     .set('Authorization', AuthorizationHeader)
  //     .send(requestSaleInvoiceBody());

  //   return request(app.getHttpServer())
  //     .get('/sale-invoices')
  //     .set('organization-id', orgainzationId)
  //     .set('Authorization', AuthorizationHeader)
  //     .expect(200);
  // });

  it('/sale-invoices/:id (GET)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody({ referenceNo: 'WooCommerce 1 #123' }));

    const getResponse = await request(app.getHttpServer())
      .get(`/sale-invoices/${response.body.id}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    // A manually typed reference does not make this an imported invoice.
    expect(getResponse.body).not.toHaveProperty('sales_channel_provider');

    // `DATE` columns are served as `YYYY-MM-DD` calendar dates, while
    // timestamp columns keep their full ISO datetime.
    expect(getResponse.body.invoice_date).toBe('2023-01-01');
    expect(getResponse.body.due_date).toBe('2023-02-01');
    expect(getResponse.body.created_at).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
    );

    return getResponse;
  });

  it('/sale-invoices/state (GET)', async () => {
    return request(app.getHttpServer())
      .get('/sale-invoices/state')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/sale-invoices/:id/payments (GET)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody());

    return request(app.getHttpServer())
      .get(`/sale-invoices/${response.body.id}/payments`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/sale-invoices/:id/writeoff (POST)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody());

    return request(app.getHttpServer())
      .post(`/sale-invoices/${response.body.id}/writeoff`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        expenseAccountId: 1024,
        date: '2023-01-01',
        reason: 'Write off reason',
      })
      .expect(200);
  });

  it('/sale-invoices/:id/cancel-writeoff (POST)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody());

    await request(app.getHttpServer())
      .post(`/sale-invoices/${response.body.id}/writeoff`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        expenseAccountId: 1024,
        date: '2023-01-01',
        reason: 'Write off reason',
      });

    return request(app.getHttpServer())
      .post(`/sale-invoices/${response.body.id}/cancel-writeoff`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/sale-invoices/:id/deliver (PUT)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...requestSaleInvoiceBody(),
        delivered: false,
      });

    return request(app.getHttpServer())
      .put(`/sale-invoices/${response.body.id}/deliver`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/sale-invoices/:id/mail (GET)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody());

    return request(app.getHttpServer())
      .get(`/sale-invoices/${response.body.id}/mail`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/sale-invoices/:id/mail (POST)', async () => {
    const response = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody());

    return request(app.getHttpServer())
      .post(`/sale-invoices/${response.body.id}/mail`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        subject: 'Email subject from here',
        to: 'a.bouhuolia@gmail.com',
        body: 'asfdasdf',
        attachInvoice: false,
      })
      .expect(200);
  });

  it('/sale-invoices (GET) filters by status with the is_not comparator', async () => {
    const invoiceNo = `E2E-${faker.string.alphanumeric(10)}`;
    const invoice = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody({ invoiceNo }))
      .expect(201);

    const invoiceIds = await getInvoiceIdsByFilterRoles([
      {
        index: 1,
        fieldKey: 'status',
        comparator: 'is_not',
        value: 'paid',
        condition: 'and',
      },
      {
        index: 2,
        fieldKey: 'invoice_no',
        comparator: 'equals',
        value: invoiceNo,
        condition: 'and',
      },
    ]);
    expect(invoiceIds).toEqual([invoice.body.id]);
  });

  it('/sale-invoices (GET) treats fully written-off discounted invoices as paid', async () => {
    const invoiceNo = `E2E-${faker.string.alphanumeric(10)}`;
    const invoice = await request(app.getHttpServer())
      .post('/sale-invoices')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestSaleInvoiceBody({ invoiceNo }))
      .expect(201);

    await request(app.getHttpServer())
      .post(`/sale-invoices/${invoice.body.id}/writeoff`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        expenseAccountId: 1024,
        date: '2023-01-01',
        reason: 'Write off reason',
      })
      .expect(200);

    const invoiceIds = await getInvoiceIdsByFilterRoles([
      {
        index: 1,
        fieldKey: 'status',
        comparator: 'is',
        value: 'paid',
        condition: 'and',
      },
      {
        index: 2,
        fieldKey: 'invoice_no',
        comparator: 'equals',
        value: invoiceNo,
        condition: 'and',
      },
    ]);
    expect(invoiceIds).toEqual([invoice.body.id]);
  });
});
