import request = require('supertest');
import { faker } from '@faker-js/faker';
import { useEnterpriseLicense } from './_utils/enterprise';
import { read, utils, type WorkBook } from 'xlsx';
import { ConflictException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { budgetEvents } from '@/modules/EE/Budgets/Budgets.events';
import { BudgetType, ERRORS } from '@/modules/EE/Budgets/types/Budgets.types';
import type { IBudgetDeletedPayload } from '@/modules/EE/Budgets/types/Budgets.types';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';
import {
  createManualJournal,
  fetchAccountsByCode,
  findNode,
} from './_utils/balance-sheet';
import { authHeaders } from './_utils/gl';

const enableFeature = (value: number) =>
  request(app.getHttpServer())
    .put('/settings')
    .set('organization-id', orgainzationId)
    .set('Authorization', AuthorizationHeader)
    .send({
      options: [{ group: 'features', key: 'budgeting', value }],
    });

const makeBudgetRequest = () => ({
  name: faker.string.uuid(),
  budget_type: BudgetType.BalanceSheet,
  description: 'The annual budget of test.',
  fromDate: '2024-01-01',
  toDate: '2024-12-31',
  entries: [
    { accountId: 1003, date: '2024-01-01', amount: 1000 },
    { accountId: 1003, date: '2024-02-01', amount: 1000 },
    { accountId: 1004, date: '2024-01-01', amount: 2000 },
  ],
});

const createBudget = async () => {
  const response = await request(app.getHttpServer())
    .post('/budgets')
    .set('organization-id', orgainzationId)
    .set('Authorization', AuthorizationHeader)
    .send(makeBudgetRequest());

  return response.body;
};

const bulkDeleteBudgets = (ids: number[]) =>
  request(app.getHttpServer())
    .post('/budgets/bulk-delete')
    .set('organization-id', orgainzationId)
    .set('Authorization', AuthorizationHeader)
    .send({ ids });

const getBudget = (id: number) =>
  request(app.getHttpServer())
    .get(`/budgets/${id}`)
    .set('organization-id', orgainzationId)
    .set('Authorization', AuthorizationHeader);

function expectBlankPercentageInExport(workbook: WorkBook) {
  const worksheet = workbook.Sheets[workbook.SheetNames[0]];
  const [headers, ...rows] = utils.sheet_to_json<string[]>(worksheet, {
    header: 1,
    defval: '',
  });
  const column = headers.indexOf('Jan 2024 - Diff. %');
  const row = rows.find(([label]) => label.trim() === 'Liabilities and Equity');
  expect(row?.[column]).toBe('');
}

useEnterpriseLicense();

describe('Budgets (e2e)', () => {
  beforeAll(async () => {
    await enableFeature(1).expect(200);
  });

  afterAll(async () => {
    await enableFeature(0).expect(200);
  });

  it('/budgets (POST)', async () => {
    const response = await request(app.getHttpServer())
      .post('/budgets')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(makeBudgetRequest())
      .expect(201);

    expect(response.body.name).toBeDefined();
    expect(response.body.budget_type).toBe(BudgetType.BalanceSheet);
    expect(response.body.entries).toHaveLength(3);
    expect(response.body.formatted_from_date).toBeDefined();
    expect(response.body.total_budget_amount).toEqual(4000);
  });

  it('/budgets/:id (GET)', async () => {
    const budget = await createBudget();

    const response = await request(app.getHttpServer())
      .get(`/budgets/${budget.id}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(response.body.id).toEqual(budget.id);
    expect(response.body.entries.length).toBeGreaterThan(0);
    expect(response.body.entries[0].account_name).toBeDefined();
  });

  it('/budgets (GET) returns the paginated list', async () => {
    const budget = await createBudget();

    const response = await request(app.getHttpServer())
      .get(
        `/budgets?page=1&pageSize=5&searchKeyword=${encodeURIComponent(budget.name)}`,
      )
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(response.body.pagination).toBeDefined();
    expect(response.body.pagination.page).toBe(1);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].budget_type).toBe(BudgetType.BalanceSheet);
    expect(response.body.data[0].total_budget_amount).toEqual(4000);
    expect(response.body.data[0].formatted_created_at).toEqual(
      expect.stringMatching(/\d/),
    );
  });

  it('/budgets/:id (PUT)', async () => {
    const budget = await createBudget();
    const { budget_type: _type, ...requestBody } = makeBudgetRequest();
    const editedBudget = {
      ...requestBody,
      entries: [
        { accountId: 1004, date: '2024-03-01', amount: 500 },
        { accountId: 1004, date: '2024-04-01', amount: 500 },
      ],
    };
    const response = await request(app.getHttpServer())
      .put(`/budgets/${budget.id}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(editedBudget)
      .expect(200);

    expect(response.body.id).toEqual(budget.id);
    expect(response.body.budget_type).toBe(BudgetType.BalanceSheet);
    expect(response.body.entries).toHaveLength(2);
    expect(response.body.total_budget_amount).toEqual(1000);
  });

  it('creates a P/L budget with income and expenses and rejects balance-sheet entries on edit', async () => {
    const { budget_type: _type, ...requestBody } = makeBudgetRequest();
    const { body: budget } = await request(app.getHttpServer())
      .post('/budgets')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...requestBody,
        budget_type: BudgetType.ProfitAndLoss,
        entries: [
          { accountId: 1025, date: '2024-01-01', amount: 1000 },
          { accountId: 1020, date: '2024-01-01', amount: 500 },
        ],
      })
      .expect(201);

    expect(budget.budget_type).toBe(BudgetType.ProfitAndLoss);
    const response = await request(app.getHttpServer())
      .put(`/budgets/${budget.id}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestBody)
      .expect(400);

    expect(response.body.errors[0].type).toBe(
      ERRORS.BUDGET_ENTRIES_ACCOUNT_TYPE_MISMATCH,
    );
    const { body: saved } = await getBudget(budget.id).expect(200);
    expect(saved.total_budget_amount).toBe(1500);
  });

  it('rejects income entries in a balance-sheet budget', async () => {
    const response = await request(app.getHttpServer())
      .post('/budgets')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...makeBudgetRequest(),
        entries: [{ accountId: 1025, date: '2024-01-01', amount: 1000 }],
      })
      .expect(400);

    expect(response.body.errors[0].type).toBe(
      ERRORS.BUDGET_ENTRIES_ACCOUNT_TYPE_MISMATCH,
    );
  });

  it('/budgets/:id (DELETE)', async () => {
    const budget = await createBudget();

    await request(app.getHttpServer())
      .delete(`/budgets/${budget.id}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    const response = await request(app.getHttpServer())
      .get(`/budgets?searchKeyword=${budget.name}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(response.body.data).toHaveLength(0);
  });

  it('bulk deletes only the selected budgets and accepts retries', async () => {
    const first = await createBudget();
    const second = await createBudget();
    const unselected = await createBudget();
    const ids = [first.id, second.id, first.id];

    await bulkDeleteBudgets(ids).expect(200);
    await bulkDeleteBudgets(ids).expect(200);

    await getBudget(first.id).expect(404);
    await getBudget(second.id).expect(404);
    await getBudget(unselected.id).expect(200);
  });

  it('rolls back the batch if a budget deletion fails', async () => {
    const first = await createBudget();
    const second = await createBudget();
    const eventEmitter = app.get(EventEmitter2);
    const rejectSecondDeletion = ({ budgetId }: IBudgetDeletedPayload) => {
      if (budgetId === second.id) {
        throw new ConflictException('Budget deletion failed.');
      }
    };

    eventEmitter.on(budgetEvents.onDeleted, rejectSecondDeletion);
    try {
      await bulkDeleteBudgets([first.id, second.id]).expect(409);
    } finally {
      eventEmitter.off(budgetEvents.onDeleted, rejectSecondDeletion);
    }

    const responses = await Promise.all([
      getBudget(first.id).expect(200),
      getBudget(second.id).expect(200),
    ]);
    for (const { body } of responses) {
      expect(body.entries).toHaveLength(3);
    }
  });

  it('rejects empty and invalid budget selections', async () => {
    await bulkDeleteBudgets([]).expect(400);
    await bulkDeleteBudgets([0, 1.5]).expect(400);
  });

  it('/budgets (POST) should reject entries outside the budget date range', () => {
    const budget = {
      ...makeBudgetRequest(),
      entries: [{ accountId: 1003, date: '2025-01-01', amount: 1000 }],
    };
    return request(app.getHttpServer())
      .post('/budgets')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(budget)
      .expect(400);
  });

  it('/budgets (POST) should reject non-existing accounts', () => {
    const budget = {
      ...makeBudgetRequest(),
      entries: [{ accountId: 999999, date: '2024-01-01', amount: 1000 }],
    };
    return request(app.getHttpServer())
      .post('/budgets')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(budget)
      .expect(400);
  });

  it('/budgets (POST) should reject duplicate account/month entries', () => {
    const budget = {
      ...makeBudgetRequest(),
      entries: [
        { accountId: 1003, date: '2024-01-01', amount: 1000 },
        { accountId: 1003, date: '2024-01-15', amount: 1000 },
      ],
    };
    return request(app.getHttpServer())
      .post('/budgets')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(budget)
      .expect(400);
  });

  it('/budgets/prefill (GET)', async () => {
    const response = await request(app.getHttpServer())
      .get('/budgets/prefill')
      .query({
        fromDate: '2024-01-01',
        toDate: '2024-12-31',
        sourceYear: 2023,
      })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(response.body.source_year).toEqual(2023);
    expect(Array.isArray(response.body.entries)).toBe(true);
  });

  it('/budgets/prefill (GET) uses the selected report basis', async () => {
    const chart = await fetchAccountsByCode();
    const journalIds: number[] = [];

    try {
      for (const [basis, amount] of [
        ['cash', 150],
        ['accrual', 300],
        [undefined, 50],
      ] as const) {
        journalIds.push(
          await createManualJournal(chart, {
            date: '2022-11-15',
            basis,
            entries: [
              { code: '10001', debit: amount },
              { code: '50002', credit: amount },
            ],
          }),
        );
      }

      for (const [basis, amount] of [
        ['cash', 200],
        ['accrual', 350],
      ] as const) {
        const { body } = await request(app.getHttpServer())
          .get('/budgets/prefill')
          .set(authHeaders())
          .query({
            from_date: '2024-11-01',
            to_date: '2024-11-30',
            source_year: 2022,
            budget_type: BudgetType.ProfitAndLoss,
            basis,
          })
          .expect(200);

        expect(body.entries).toContainEqual({
          account_id: chart['50002'].id,
          date: '2024-11-01',
          amount,
        });
      }
    } finally {
      for (const id of journalIds) {
        await request(app.getHttpServer())
          .delete(`/manual-journals/${id}`)
          .set(authHeaders())
          .expect(200);
      }
    }
  });

  it('prefills balance sheet opening balances once for Budget vs. Actual', async () => {
    const chart = await fetchAccountsByCode();
    const accountIds: number[] = [];
    const journalIds: number[] = [];
    let budgetId: number | undefined;

    const createAccount = async (accountType: string) => {
      const code = faker.string.alphanumeric({ length: 6 }).toUpperCase();
      const name = `Budget prefill ${faker.string.uuid()}`;
      const { body } = await request(app.getHttpServer())
        .post('/accounts')
        .set(authHeaders())
        .send({ code, name, accountType })
        .expect(201);

      accountIds.push(body.id);
      chart[code] = { id: body.id, name, accountType };
      return code;
    };

    try {
      const cash = await createAccount('cash');
      const equity = await createAccount('equity');
      journalIds.push(
        await createManualJournal(chart, {
          date: '2023-12-31',
          entries: [
            { code: cash, debit: 1000 },
            { code: equity, credit: 1000 },
          ],
        }),
      );
      journalIds.push(
        await createManualJournal(chart, {
          date: '2024-01-01',
          entries: [
            { code: cash, debit: 60 },
            { code: '50002', credit: 60 },
          ],
        }),
      );

      const fromDate = '2024-01-01';
      const toDate = '2024-02-29';
      const budgetType = BudgetType.BalanceSheet;
      const { body: prefill } = await request(app.getHttpServer())
        .get('/budgets/prefill')
        .set(authHeaders())
        .query({
          fromDate,
          toDate,
          budgetType,
          sourceYear: 2024,
          basis: 'cash',
        })
        .expect(200);

      const entries = prefill.entries.filter(({ account_id }) =>
        accountIds.includes(account_id),
      );
      expect(entries).toEqual([
        { account_id: chart[cash].id, date: fromDate, amount: 1060 },
        { account_id: chart[equity].id, date: fromDate, amount: 1000 },
      ]);

      const { body: budget } = await request(app.getHttpServer())
        .post('/budgets')
        .set(authHeaders())
        .send({
          name: faker.string.uuid(),
          budgetType,
          fromDate,
          toDate,
          entries,
        })
        .expect(201);
      budgetId = budget.id;

      const { body: report } = await request(app.getHttpServer())
        .get('/reports/budget-vs-actual')
        .set(authHeaders())
        .query({ budgetId, displayColumnsBy: 'month', basis: 'cash' })
        .expect(200);

      const accountCells = entries.map(
        ({ account_id }) =>
          findNode(report.data.rows, `account:${account_id}`)?.cells,
      );
      const expectedCells = entries.map(({ amount }) => {
        const cell = { budget: amount, actual: amount, difference: 0 };
        return [cell, cell];
      });
      expect(accountCells).toMatchObject(expectedCells);
    } finally {
      const cleanupPaths = [
        ...(budgetId === undefined ? [] : [`/budgets/${budgetId}`]),
        ...journalIds.map((id) => `/manual-journals/${id}`),
        ...accountIds.map((id) => `/accounts/${id}`),
      ];
      await cleanupPaths.reduce(async (previous, path) => {
        await previous;
        await request(app.getHttpServer())
          .delete(path)
          .set(authHeaders())
          .expect(200);
      }, Promise.resolve());
    }
  });

  it('/budgets/prefill (GET) rejects a source year after the budget year', () => {
    return request(app.getHttpServer())
      .get('/budgets/prefill')
      .query({
        fromDate: '2024-01-01',
        toDate: '2024-12-31',
        sourceYear: 2025,
      })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(400);
  });

  it('/reports/budget-vs-actual (GET)', async () => {
    const budget = await createBudget();

    const response = await request(app.getHttpServer())
      .get('/reports/budget-vs-actual')
      .query({ budgetId: budget.id, displayColumnsBy: 'month' })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(response.body.data).toBeDefined();
    expect(response.body.data.periods).toHaveLength(12);
    expect(response.body.data.accounts.length).toBeGreaterThan(0);
    expect(response.body.data.totals.total.budget).toEqual(4000);
    expect(
      response.body.data.totals.periods.slice(0, 3).map(({ budget }) => budget),
    ).toEqual([3000, 4000, 4000]);
    expect(response.body.data.rows.map(({ id }) => id)).toEqual([
      'ASSETS',
      'LIABILITY_EQUITY',
    ]);
    expect(response.body.data.rows[0].total.budget).toEqual(4000);

    // The difference should equal the actual minus the budget and the
    // percentage should equal the difference over the budget.
    const total = response.body.data.totals.total;
    expect(total.difference).toEqual(total.actual - total.budget);
    expect(total.difference_percentage).toEqual(
      total.difference / total.budget,
    );
    expect(response.body.data.rows[1].total).toMatchObject({
      budget: 0,
      difference_percentage: null,
      formatted_difference_percentage: '',
    });
    expect(response.body.meta.budget_name).toEqual(budget.name);
  });

  it('/reports/budget-vs-actual (GET) with table accept type', async () => {
    const budget = await createBudget();

    const response = await request(app.getHttpServer())
      .get('/reports/budget-vs-actual')
      .query({ budgetId: budget.id })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .set('Accept', 'application/json+table')
      .expect(200);

    expect(response.body.table).toBeDefined();
    expect(response.body.table.columns.length).toBeGreaterThan(0);
    expect(response.body.table.rows.map(({ id }) => id)).toEqual([
      'ASSETS',
      'LIABILITY_EQUITY',
    ]);
    const [currentAssets] = response.body.table.rows[0].children;
    expect(currentAssets.id).toEqual('CURRENT_ASSETS');
    const cashGroup = currentAssets.children.find(
      ({ id }) => id === 'CASH_EQUIVALENTS',
    );
    expect(cashGroup.children.at(-1)).toMatchObject({
      row_types: ['TOTAL'],
      cells: expect.arrayContaining([
        { key: 'account', value: 'Total Cash and cash equivalents' },
      ]),
    });

    // The budget and actual columns are grouped under each period.
    const periodColumn = response.body.table.columns.find(
      (column) => column.key === 'period-2024-01',
    );
    expect(periodColumn).toBeDefined();
    expect(periodColumn.children.map((column) => column.key)).toEqual([
      'budget_2024-01',
      'actual_2024-01',
    ]);

    expect(response.body.table.columns.map(({ key }) => key)).not.toContain(
      'total',
    );
  });

  it('/reports/budget-vs-actual (GET) rejects dates outside the saved budget', async () => {
    const budget = await createBudget();

    await request(app.getHttpServer())
      .get('/reports/budget-vs-actual')
      .query({ budgetId: budget.id, fromDate: '2023-12-31' })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .set('Accept', 'application/json+table')
      .expect(400);

    await request(app.getHttpServer())
      .get('/reports/budget-vs-actual')
      .query({ budgetId: budget.id, toDate: '2025-01-01' })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .set('Accept', 'application/csv')
      .expect(400);
  });

  it('/reports/budget-vs-actual (GET) with the difference columns toggled on', async () => {
    const budget = await createBudget();

    const response = await request(app.getHttpServer())
      .get('/reports/budget-vs-actual')
      .query({
        budgetId: budget.id,
        showDifference: true,
        showDifferencePercentage: true,
      })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .set('Accept', 'application/json+table')
      .expect(200);

    const periodColumn = response.body.table.columns.find(
      (column) => column.key === 'period-2024-01',
    );
    expect(periodColumn.children.map((column) => column.key)).toEqual([
      'budget_2024-01',
      'actual_2024-01',
      'difference_2024-01',
      'difference_percentage_2024-01',
    ]);
    const liabilitiesAndEquity = response.body.table.rows.find(
      (row) => row.id === 'LIABILITY_EQUITY',
    );
    expect(liabilitiesAndEquity.cells).toContainEqual({
      key: 'difference_percentage_2024-01',
      value: '',
    });
  });

  it('/reports/budget-vs-actual (GET) with CSV accept type', async () => {
    const budget = await createBudget();

    const response = await request(app.getHttpServer())
      .get('/reports/budget-vs-actual')
      .query({ budgetId: budget.id, showDifferencePercentage: true })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .set('Accept', 'application/csv')
      .expect(200);

    expect(response.headers['content-type']).toContain('text/csv');
    expect(response.text.split('\n').length).toBeGreaterThan(3);

    // Nested column groups are flattened into composed headers on export.
    const header = response.text.split('\n')[0];
    expect(header).toContain('Jan 2024 - Budget');
    expect(header).not.toContain('Total - Budget');
    expectBlankPercentageInExport(
      read(response.text, { type: 'string', raw: true }),
    );
  });

  it('/reports/budget-vs-actual (GET) with XLSX accept type', async () => {
    const budget = await createBudget();

    const response = await request(app.getHttpServer())
      .get('/reports/budget-vs-actual')
      .query({ budgetId: budget.id, showDifferencePercentage: true })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .set('Accept', 'application/xlsx')
      .buffer(true)
      .parse((message, callback) => {
        const chunks: Buffer[] = [];
        message.on('data', (chunk) => chunks.push(chunk));
        message.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200)
      .expect(
        'Content-Type',
        /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/,
      );

    expect(Buffer.isBuffer(response.body)).toBe(true);
    expectBlankPercentageInExport(read(response.body, { type: 'buffer' }));
  });

  it.each([
    {
      budgetType: BudgetType.BalanceSheet,
      report: 'balance-sheet',
      fromDate: '2024-01-01',
      actualCode: '10001',
      budgetCode: '10003',
    },
    {
      budgetType: BudgetType.ProfitAndLoss,
      report: 'profit-loss-sheet',
      fromDate: '2023-12-01',
      actualCode: '50002',
      budgetCode: '50001',
    },
  ])(
    'matches the $report rows and actual amounts on a cash basis',
    async ({ budgetType, report, fromDate, actualCode, budgetCode }) => {
      const chart = await fetchAccountsByCode();
      const journalId = await createManualJournal(chart, {
        date: fromDate,
        basis: 'cash',
        entries: [
          { code: '10001', debit: 750 },
          { code: '50002', credit: 750 },
        ],
      });

      try {
        const toDate = '2024-02-29';
        const budget = await request(app.getHttpServer())
          .post('/budgets')
          .set(authHeaders())
          .send({
            name: faker.string.uuid(),
            budget_type: budgetType,
            fromDate,
            toDate,
            entries: [
              { accountId: chart[budgetCode].id, date: fromDate, amount: 1000 },
            ],
          })
          .expect(201);
        const source = await request(app.getHttpServer())
          .get(`/reports/${report}`)
          .query({
            fromDate,
            toDate,
            displayColumnsType: 'date_periods',
            displayColumnsBy: 'month',
            basis: 'cash',
          })
          .set(authHeaders())
          .expect(200);
        const comparison = await request(app.getHttpServer())
          .get('/reports/budget-vs-actual')
          .query({
            budgetId: budget.body.id,
            displayColumnsBy: 'month',
            basis: 'cash',
          })
          .set(authHeaders())
          .expect(200);
        expect(comparison.body.query.basis).toBe('cash');
        const sourceRows = (rows) =>
          rows.map((row) => ({
            id: typeof row.id === 'number' ? `account:${row.id}` : row.id,
            name: row.name,
            periods: row.horizontal_totals.map(({ total }) => total.amount),
            total: row.total.amount,
            children: sourceRows(row.children ?? []),
          }));
        const comparisonRows = (rows) =>
          rows.map((row) => ({
            id: row.id,
            name: row.name,
            periods: row.cells.map(({ actual }) => actual),
            total: row.total.actual,
            children: comparisonRows(row.children ?? []),
          }));
        expect(comparisonRows(comparison.body.data.rows)).toEqual(
          sourceRows(source.body.data),
        );
        const actualAccountId = chart[actualCode].id;
        const budgetAccountId = chart[budgetCode].id;
        const row = findNode(
          comparison.body.data.rows,
          `account:${actualAccountId}`,
        );
        expect(row.total).toMatchObject({ budget: 0 });
        expect(row.cells[0].actual).not.toBe(0);
        if (budgetType === BudgetType.BalanceSheet) {
          const closingBalance = findNode(source.body.data, actualAccountId)
            .total.amount;
          expect(row.cells.at(-1).actual).toBeCloseTo(closingBalance, 2);
        }
        const budgetedRow = findNode(
          comparison.body.data.rows,
          `account:${budgetAccountId}`,
        );
        expect(budgetedRow.cells[0]).toMatchObject({
          budget: 1000,
          difference: budgetedRow.cells[0].actual - 1000,
        });
        const isBalanceSheet = budgetType === BudgetType.BalanceSheet;
        expect(budgetedRow.cells.at(-1).budget).toBe(isBalanceSheet ? 1000 : 0);
        expect(comparison.body.data.totals.total.budget).toEqual(1000);

        const fetchComparison = (filter: Record<string, boolean | string>) =>
          request(app.getHttpServer())
            .get('/reports/budget-vs-actual')
            .query({ budgetId: budget.body.id, basis: 'cash', ...filter })
            .set(authHeaders())
            .expect(200);

        const [actualOnly, budgetOnly, combined, outsideBudgetMonth] =
          await Promise.all([
            fetchComparison({ none_transactions: true }),
            fetchComparison({ budget_accounts: true }),
            fetchComparison({ budget_accounts: true, none_transactions: true }),
            fetchComparison({ budget_accounts: true, from_date: '2024-02-01' }),
          ]);
        const accountIds = (response: request.Response) =>
          response.body.data.accounts.map(({ account_id }) => account_id);

        expect(accountIds(actualOnly)).toContain(actualAccountId);
        expect(findNode(actualOnly.body.data.rows, row.id)?.total).toEqual(
          row.total,
        );
        expect(accountIds(budgetOnly)).toEqual([budgetAccountId]);
        expect(findNode(budgetOnly.body.data.rows, row.id)).toBeUndefined();
        const summarizeRows = (rows) =>
          rows.map(({ id, cells, total }) => ({ id, cells, total }));
        const unfiltered = comparison.body.data;
        for (const filtered of [actualOnly, budgetOnly, combined]) {
          expect(summarizeRows(filtered.body.data.rows)).toEqual(
            summarizeRows(unfiltered.rows),
          );
          expect(filtered.body.data.totals).toEqual(unfiltered.totals);
        }
        expect(accountIds(combined).sort()).toEqual(
          [...new Set([...accountIds(actualOnly), budgetAccountId])].sort(),
        );
        expect(
          findNode(combined.body.data.rows, budgetedRow.id)?.cells,
        ).toEqual(budgetedRow.cells);
        expect(accountIds(outsideBudgetMonth)).toEqual([budgetAccountId]);
        expect(outsideBudgetMonth.body.data.totals.total.budget).toBe(
          isBalanceSheet ? 1000 : 0,
        );
      } finally {
        await request(app.getHttpServer())
          .delete(`/manual-journals/${journalId}`)
          .set(authHeaders())
          .expect(200);
      }
    },
  );

  it('rejects the budgeting endpoints when the feature is disabled', async () => {
    await enableFeature(0).expect(200);

    const budgetsResponse = await request(app.getHttpServer())
      .get('/budgets')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(400);

    expect(budgetsResponse.body.errors[0].type).toBe(
      'BUDGETING_FEATURE_NOT_ENABLED',
    );

    const reportResponse = await request(app.getHttpServer())
      .get('/reports/budget-vs-actual')
      .query({ budgetId: 1 })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(400);

    expect(reportResponse.body.errors[0].type).toBe(
      'BUDGETING_FEATURE_NOT_ENABLED',
    );
  });
});
