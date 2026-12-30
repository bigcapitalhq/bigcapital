import request = require('supertest');
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { authHeaders } from './_utils/gl';
import { createBankAccount, getTenantDb } from './_utils/reconciliation';
import { app } from './init-app-test';

/** Exercises account transaction pages with explicit and default pagination. */
describe('Account transaction pagination (e2e)', () => {
  const accounts: number[] = [];
  let expectedRows: { id: number }[];

  /** Requests transactions using the same query parameters as the SDK. */
  const transactions = (params: Record<string, number>) =>
    request(app.getHttpServer())
      .get('/accounts/transactions')
      .set(authHeaders())
      .query({ account_id: accounts[0], ...params });

  /** Seeds backdated, split and undated postings with cash-basis and other-account controls. */
  beforeAll(async () => {
    const db = await getTenantDb();
    const accountId = await createBankAccount();
    accounts.push(accountId);
    const otherAccountId = await createBankAccount();
    accounts.push(otherAccountId);

    /** Inserts one posting with a shared journal reference and returns its unique ID. */
    const post = async (
      date?: string,
      basis?: AccountingBasis,
      account = accountId,
    ) => {
      const row = await AccountTransaction.query(db).insert({
        accountId: account,
        date,
        basis,
        referenceType: 'Journal',
        referenceId: 123,
        currencyCode: 'USD',
        exchangeRate: 1,
        debit: 10,
        credit: 0,
      });
      return row.id;
    };

    const newest = await post('2034-04-03');
    const firstSplit = await post('2034-04-02');
    const secondSplit = await post('2034-04-02', AccountingBasis.Accrual);
    const oldest = await post('2034-04-01');
    const undated = await post();
    await post('2034-04-01', AccountingBasis.Cash);
    await post('2034-04-01', undefined, otherAccountId);

    expectedRows = [
      { id: newest },
      { id: secondSplit },
      { id: firstSplit },
      { id: oldest },
      { id: undated },
    ];
  });

  /** Removes only the postings and accounts created for this suite. */
  afterAll(async () => {
    const db = await getTenantDb();
    for (const accountId of accounts) {
      await AccountTransaction.query(db).where({ accountId }).delete();
      await request(app.getHttpServer())
        .delete(`/accounts/${accountId}`)
        .set(authHeaders())
        .expect(200);
    }
  });

  /** Checks the first, middle, partial and empty pages against the filtered total. */
  it('orders postings by descending date and ID within the requested account', async () => {
    for (const page of [1, 2, 3, 4]) {
      const response = await transactions({ page, page_size: 2 }).expect(200);
      expect(response.body).toMatchObject({
        data: expectedRows.slice((page - 1) * 2, page * 2),
        pagination: { page, page_size: 2, total: 5 },
      });
    }
  });

  /** Checks the default for each omitted pagination option. */
  it('defaults to page 1 and a page size of 50', async () => {
    const first = await transactions({ page_size: 2 }).expect(200);
    expect(first.body).toMatchObject({
      data: expectedRows.slice(0, 2),
      pagination: { page: 1, page_size: 2, total: 5 },
    });
    const all = await transactions({ page: 1 }).expect(200);
    expect(all.body).toMatchObject({
      data: expectedRows,
      pagination: { page: 1, page_size: 50, total: 5 },
    });
  });

  /** Verifies the default page preserves the original transaction reference. */
  it('returns the first page when both pagination parameters are omitted', async () => {
    const response = await transactions({}).expect(200);
    expect(response.body).toMatchObject({
      data: expectedRows,
      pagination: { page: 1, page_size: 50, total: 5 },
    });
    expect(response.body.data[0].transaction_id).toBe(123);
  });

  /** Rejects page numbers and sizes that are not positive integers. */
  it('validates both pagination parameters', async () => {
    await transactions({ page: 0 }).expect(400);
    await transactions({ page_size: -1 }).expect(400);
    await transactions({ page: 1.5 }).expect(400);
    await transactions({ page_size: 2.5 }).expect(400);
  });
});
