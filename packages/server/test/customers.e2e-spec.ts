import request = require('supertest');
import { faker } from '@faker-js/faker';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

let itemId: number;

const authHeaders = () => ({
  'organization-id': orgainzationId,
  Authorization: AuthorizationHeader,
});

const createCustomer = async (overrides: Record<string, any> = {}) => {
  const response = await request(app.getHttpServer())
    .post('/customers')
    .set(authHeaders())
    .send({
      customerType: 'business',
      currencyCode: 'USD',
      displayName: faker.commerce.productName(),
      email: faker.internet.email(),
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
      ...overrides,
    })
    .expect(201);

  return response.body;
};

const editCustomer = (customerId: number, body: Record<string, any> = {}) =>
  request(app.getHttpServer())
    .put(`/customers/${customerId}`)
    .set(authHeaders())
    .send({
      customerType: 'business',
      displayName: faker.commerce.productName(),
      email: faker.internet.email(),
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
      ...body,
    });

const createSaleInvoice = async (customerId: number) => {
  await request(app.getHttpServer())
    .post('/sale-invoices')
    .set(authHeaders())
    .send({
      customerId,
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
          itemId,
          quantity: 1,
          rate: 100,
          description: 'Item description...',
        },
      ],
    })
    .expect(201);
};

describe('Customers (e2e)', () => {
  beforeAll(async () => {
    await request(app.getHttpServer())
      .put('/transactions-locking/cancel-lock')
      .set(authHeaders())
      .send({ reason: 'Cancel lock for e2e test' });

    const item = await request(app.getHttpServer())
      .post('/items')
      .set(authHeaders())
      .send({
        name: `${faker.commerce.productName()} ${Date.now()}-${faker.string.alphanumeric(
          { length: 4 },
        )}`,
        type: 'service',
        sellable: true,
        purchasable: true,
        sellAccountId: 1026,
        costAccountId: 1019,
        costPrice: 100,
        sellPrice: 100,
      })
      .expect(201);
    itemId = parseInt(item.body.id, 10);
  });

  it('/customers (POST)', () => {
    return request(app.getHttpServer())
      .post('/customers')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        customerType: 'business',
        currencyCode: 'USD',
        displayName: faker.commerce.productName(),
        email: faker.internet.email(),
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
      })
      .expect(201);
  });

  it('/customers/:id (GET)', async () => {
    const response = await request(app.getHttpServer())
      .post('/customers')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        customerType: 'business',
        currencyCode: 'USD',
        displayName: faker.commerce.productName(),
        email: faker.internet.email(),
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
      });
    const customerId = response.body.id;

    return request(app.getHttpServer())
      .get(`/customers/${customerId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/customers/:id (DELETE)', async () => {
    const response = await request(app.getHttpServer())
      .post('/customers')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        customerType: 'business',
        currencyCode: 'USD',
        displayName: faker.commerce.productName(),
        email: faker.internet.email(),
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
      });
    const customerId = response.body.id;

    return request(app.getHttpServer())
      .delete(`/customers/${customerId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/customers/:id (PUT)', async () => {
    const response = await request(app.getHttpServer())
      .post('/customers')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        customerType: 'business',
        currencyCode: 'USD',
        displayName: faker.commerce.productName(),
        email: faker.internet.email(),
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
      });
    const customerId = response.body.id;

    return request(app.getHttpServer())
      .put(`/customers/${customerId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        customerType: 'business',
        currencyCode: 'USD',
        displayName: faker.commerce.productName(),
        email: faker.internet.email(),
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
      })
      .expect(200);
  });

  it('/customers/:id (PUT) updates currency when customer has no financial history', async () => {
    const customer = await createCustomer({ currencyCode: 'USD' });

    await editCustomer(customer.id, { currencyCode: 'EUR' }).expect(200);

    const response = await request(app.getHttpServer())
      .get(`/customers/${customer.id}`)
      .set(authHeaders())
      .expect(200);

    expect(response.body.currency_code).toBe('EUR');
  });

  it('/customers/:id (PUT) rejects changing currency when customer has an opening balance', async () => {
    const customer = await createCustomer({
      currencyCode: 'USD',
      openingBalance: 100,
      openingBalanceAt: '2023-01-01',
    });

    const response = await editCustomer(customer.id, {
      currencyCode: 'EUR',
    }).expect(400);

    expect(response.body.errors[0].type).toBe(
      'CUSTOMER_CANNOT_CHANGE_CURRENCY',
    );

    const saved = await request(app.getHttpServer())
      .get(`/customers/${customer.id}`)
      .set(authHeaders())
      .expect(200);
    expect(saved.body.currency_code).toBe('USD');
  });

  it('/customers/:id (PUT) rejects changing currency when customer has invoices', async () => {
    const customer = await createCustomer({ currencyCode: 'USD' });
    await createSaleInvoice(customer.id);

    const response = await editCustomer(customer.id, {
      currencyCode: 'EUR',
    }).expect(400);

    expect(response.body.errors[0].type).toBe(
      'CUSTOMER_CANNOT_CHANGE_CURRENCY',
    );

    const saved = await request(app.getHttpServer())
      .get(`/customers/${customer.id}`)
      .set(authHeaders())
      .expect(200);
    expect(saved.body.currency_code).toBe('USD');
  });

  it('/customers/:id (PUT) allows saving the same currency when customer has invoices', async () => {
    const customer = await createCustomer({ currencyCode: 'USD' });
    await createSaleInvoice(customer.id);

    await editCustomer(customer.id, { currencyCode: 'USD' }).expect(200);

    const saved = await request(app.getHttpServer())
      .get(`/customers/${customer.id}`)
      .set(authHeaders())
      .expect(200);
    expect(saved.body.currency_code).toBe('USD');
  });
});
