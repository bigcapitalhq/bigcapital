import request = require('supertest');
import { faker } from '@faker-js/faker';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

let itemId: number;

const authHeaders = () => ({
  'organization-id': orgainzationId,
  Authorization: AuthorizationHeader,
});

const createVendor = async (overrides: Record<string, any> = {}) => {
  const response = await request(app.getHttpServer())
    .post('/vendors')
    .set(authHeaders())
    .send({
      displayName: faker.commerce.productName(),
      email: faker.internet.email(),
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
      currencyCode: 'USD',
      ...overrides,
    })
    .expect(201);

  return response.body;
};

const editVendor = (vendorId: number, body: Record<string, any> = {}) =>
  request(app.getHttpServer())
    .put(`/vendors/${vendorId}`)
    .set(authHeaders())
    .send({
      displayName: faker.commerce.productName(),
      email: faker.internet.email(),
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
      ...body,
    });

const createBill = async (vendorId: number) => {
  await request(app.getHttpServer())
    .post('/bills')
    .set(authHeaders())
    .send({
      vendorId,
      billDate: '2023-01-01',
      dueDate: '2023-02-01',
      billNumber: faker.string.alphanumeric(10),
      referenceNo: 'REF-000201',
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

describe.only('Vendors (e2e)', () => {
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

  it('/vendors (POST)', () => {
    return request(app.getHttpServer())
      .post('/vendors')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        displayName: faker.commerce.productName(),
        email: faker.internet.email(),
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
      })
      .expect(201);
  });

  it('/vendors/:id (PUT)', async () => {
    const response = await request(app.getHttpServer())
      .post('/vendors')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        displayName: faker.commerce.productName(),
        email: faker.internet.email(),
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
      });
    const vendorId = response.body.id;

    return request(app.getHttpServer())
      .put(`/vendors/${vendorId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        displayName: faker.commerce.productName(),
        email: faker.internet.email(),
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
      })
      .expect(200);
  });

  it('/vendors/:id (GET)', async () => {
    const response = await request(app.getHttpServer())
      .post('/vendors')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        displayName: faker.commerce.productName(),
        email: faker.internet.email(),
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
      });
    const vendorId = response.body.id;

    return request(app.getHttpServer())
      .get(`/vendors/${vendorId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/vendors/:id (DELETE)', async () => {
    const response = await request(app.getHttpServer())
      .post('/vendors')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        displayName: faker.commerce.productName(),
      });
    const vendorId = response.body.id;

    return request(app.getHttpServer())
      .delete(`/vendors/${vendorId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/vendors/:id (PUT) updates currency when vendor has no financial history', async () => {
    const vendor = await createVendor({ currencyCode: 'USD' });

    await editVendor(vendor.id, { currencyCode: 'EUR' }).expect(200);

    const response = await request(app.getHttpServer())
      .get(`/vendors/${vendor.id}`)
      .set(authHeaders())
      .expect(200);

    expect(response.body.currency_code).toBe('EUR');
  });

  it('/vendors/:id (PUT) rejects changing currency when vendor has an opening balance', async () => {
    const vendor = await createVendor({
      currencyCode: 'USD',
      openingBalance: 100,
      openingBalanceAt: '2023-01-01',
    });

    const response = await editVendor(vendor.id, {
      currencyCode: 'EUR',
    }).expect(400);

    expect(response.body.errors[0].type).toBe('VENDOR_CANNOT_CHANGE_CURRENCY');

    const saved = await request(app.getHttpServer())
      .get(`/vendors/${vendor.id}`)
      .set(authHeaders())
      .expect(200);
    expect(saved.body.currency_code).toBe('USD');
  });

  it('/vendors/:id (PUT) rejects changing currency when vendor has bills', async () => {
    const vendor = await createVendor({ currencyCode: 'USD' });
    await createBill(vendor.id);

    const response = await editVendor(vendor.id, {
      currencyCode: 'EUR',
    }).expect(400);

    expect(response.body.errors[0].type).toBe('VENDOR_CANNOT_CHANGE_CURRENCY');

    const saved = await request(app.getHttpServer())
      .get(`/vendors/${vendor.id}`)
      .set(authHeaders())
      .expect(200);
    expect(saved.body.currency_code).toBe('USD');
  });

  it('/vendors/:id (PUT) allows saving the same currency when vendor has bills', async () => {
    const vendor = await createVendor({ currencyCode: 'USD' });
    await createBill(vendor.id);

    await editVendor(vendor.id, { currencyCode: 'USD' }).expect(200);

    const saved = await request(app.getHttpServer())
      .get(`/vendors/${vendor.id}`)
      .set(authHeaders())
      .expect(200);
    expect(saved.body.currency_code).toBe('USD');
  });
});
