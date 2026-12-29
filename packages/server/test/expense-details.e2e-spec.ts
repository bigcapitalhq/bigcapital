import request = require('supertest');
import { faker } from '@faker-js/faker';
import { app } from './init-app-test';
import {
  type AccountsByCode,
  fetchAccountsByCode,
} from './_utils/balance-sheet';
import { authHeaders } from './_utils/gl';

describe('Expense Details (e2e)', () => {
  const from = '2034-06-10';
  const to = '2034-06-11';
  const range = { from_date: from, to_date: to };
  const expenseRef = faker.string.alphanumeric(12);
  const bankRef = faker.string.alphanumeric(12);
  const bankNumber = faker.string.alphanumeric(10);
  const fixtures: string[] = [];
  let accounts: AccountsByCode;
  let expenseId: number;
  let draftId: number;
  let bankId: number;

  const report = () =>
    request(app.getHttpServer())
      .get('/reports/expense-details')
      .set(authHeaders())
      .set('Accept-Language', 'en');

  const create = async (path: string, body: object): Promise<number> => {
    const res = await request(app.getHttpServer())
      .post(path)
      .set(authHeaders())
      .send(body)
      .expect(201);
    fixtures.push(`${path}/${res.body.id}`);
    return res.body.id;
  };

  beforeAll(async () => {
    accounts = await fetchAccountsByCode();
    const expense = {
      paymentDate: from,
      paymentAccountId: accounts['10001'].id,
      branchId: 1,
      currencyCode: 'EUR',
      exchangeRate: 1.25,
      categories: [
        { index: 1, expenseAccountId: accounts['40003'].id, amount: 10 },
        { index: 2, expenseAccountId: accounts['40004'].id, amount: 40 },
      ],
    };
    expenseId = await create('/expenses', {
      ...expense,
      referenceNo: expenseRef,
      publish: true,
    });
    draftId = await create('/expenses', { ...expense, publish: false });
    bankId = await create('/banking/transactions', {
      date: to,
      transactionType: 'other_expense',
      transactionNumber: bankNumber,
      referenceNo: bankRef,
      description: 'Bank expense',
      amount: 15,
      cashflowAccountId: accounts['10001'].id,
      creditAccountId: accounts['40003'].id,
      branchId: 1,
      publish: true,
    });
  });

  afterAll(async () => {
    for (const path of fixtures) {
      await request(app.getHttpServer())
        .delete(path)
        .set(authHeaders())
        .expect(200);
    }
  });

  it('lists each posted category once in base currency and excludes drafts', async () => {
    const { body } = await report().query(range).expect(200);
    const expenses = body.data.filter(
      ({ reference_type }) => reference_type === 'Expense',
    );
    const rows = expenses.filter(
      ({ reference_id }) => reference_id === expenseId,
    );
    const common = {
      date: from,
      transaction_type: 'Expense',
      reference_number: expenseRef,
      paid_through: accounts['10001'].name,
    };
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual(
      expect.objectContaining({
        ...common,
        category: accounts['40003'].name,
        amount: 12.5,
      }),
    );
    expect(rows).toContainEqual(
      expect.objectContaining({
        ...common,
        category: accounts['40004'].name,
        amount: 50,
      }),
    );
    expect(expenses).not.toContainEqual(
      expect.objectContaining({ reference_id: draftId }),
    );
    const bankRows = body.data.filter(
      ({ reference_type, reference_id }) =>
        reference_type === 'CashflowTransaction' && reference_id === bankId,
    );
    expect(bankRows).toMatchObject([
      {
        date: to,
        transaction_type: 'OtherExpense',
        transaction_number: bankNumber,
        reference_number: bankRef,
        category: accounts['40003'].name,
        paid_through: accounts['10001'].name,
        amount: 15,
      },
    ]);
  });

  it.each([
    [from, expenseRef, bankRef],
    [to, bankRef, expenseRef],
  ])('limits both date boundaries to %s', async (date, included, excluded) => {
    const { body } = await report()
      .query({ from_date: date, to_date: date })
      .expect(200);
    const references = body.data.map(
      ({ reference_number }) => reference_number,
    );
    expect(references).toContain(included);
    expect(references).not.toContain(excluded);
  });

  it('filters the formatted table by transaction type and keeps the other options', async () => {
    const { body } = await report()
      .query({ ...range, transaction_type: 'OtherExpense' })
      .set('Accept', 'application/json+table')
      .expect(200);

    expect(body.meta.sheet_name).toBe('Expense Details');
    expect(body.table.columns.map(({ label }) => label)).toEqual([
      'Date',
      'Transaction Type',
      'Transaction Number',
      'Reference #',
      'Category',
      'Paid Through',
      'Amount',
    ]);
    expect(body.transaction_types.map(({ value }) => value)).toEqual(
      expect.arrayContaining(['Expense', 'OtherExpense']),
    );
    const references = body.table.rows.map(({ cells }) => cells[3].value);
    expect(references).toContain(bankRef);
    expect(references).not.toContain(expenseRef);
  });

  it.each([
    { from_date: to, to_date: from },
    { from_date: '2034-02-30', to_date: to },
  ])('rejects an invalid date range %j', (query) =>
    report().query(query).expect(400),
  );
});
