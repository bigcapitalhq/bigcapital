import request = require('supertest');
import { faker } from '@faker-js/faker';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';
import { authHeaders, fetchLegs, sumCredits, sumDebits } from './_utils/gl';

const createOwnerContributionTransaction = () => ({
  date: '2024-01-01',
  transactionNumber: faker.string.alphanumeric(10),
  referenceNo: faker.string.alphanumeric(8),
  transactionType: 'owner_contribution',
  description: faker.lorem.sentence(),
  amount: faker.number.float({ min: 100, max: 10000, precision: 2 }),
  // exchangeRate: 1,
  // currencyCode: 'USD',
  creditAccountId: 1014,
  cashflowAccountId: 1000,
  publish: true,
  branchId: 1,
  // plaidTransactionId: faker.string.uuid()
});

describe('Banking Transactions (e2e)', () => {
  it('/banking/transactions (POST)', () => {
    return request(app.getHttpServer())
      .post('/banking/transactions')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createOwnerContributionTransaction())
      .expect(201);
  });

  /** Both successful requests must leave a cashflow and a balanced journal. */
  it('posts concurrent contributions to the same accounts in full', async () => {
    /** Uses a distinct amount to identify each contribution after the concurrent writes. */
    const contribute = (amount: number) =>
      request(app.getHttpServer())
        .post('/banking/transactions')
        .set(authHeaders())
        .send({ ...createOwnerContributionTransaction(), amount })
        .expect(201);

    const amounts = [100, 200];
    const responses = await Promise.all(amounts.map(contribute));
    for (const [index, response] of responses.entries()) {
      const id = response.body.id;
      const amount = amounts[index];
      const path = `/banking/transactions/${id}`;
      const detail = await request(app.getHttpServer())
        .get(path)
        .set(authHeaders())
        .expect(200);
      expect(detail.body.amount).toBe(amount);
      const legs = await fetchLegs('CashflowTransaction', id);
      expect(legs).toHaveLength(2);
      expect(sumDebits(legs)).toBe(amount);
      expect(sumCredits(legs)).toBe(amount);
      await request(app.getHttpServer())
        .delete(path)
        .set(authHeaders())
        .expect(200);
    }
  });

  it('/banking/transactions/:id (GET)', async () => {
    const transaction = createOwnerContributionTransaction();
    const response = await request(app.getHttpServer())
      .post('/banking/transactions')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(transaction)
      .expect(201);

    const transactionId = response.body.id;

    return request(app.getHttpServer())
      .get(`/banking/transactions/${transactionId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/banking/transactions/:id (DELETE)', async () => {
    const transaction = createOwnerContributionTransaction();
    const response = await request(app.getHttpServer())
      .post('/banking/transactions')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(transaction)
      .expect(201);

    const transactionId = response.body.id;

    return request(app.getHttpServer())
      .delete(`/banking/transactions/${transactionId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });
});
