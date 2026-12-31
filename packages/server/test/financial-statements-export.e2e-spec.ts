import request = require('supertest');
import { faker } from '@faker-js/faker';
import { read, utils } from 'xlsx';
import { app } from './init-app-test';
import { authHeaders, cancelTransactionsLock } from './_utils/gl';

/**
 * Verifies that report exports show parent account amounts only in their
 * closing rows.
 */
describe('Financial statement exports (e2e)', () => {
  const suffix = faker.string.alphanumeric(10);
  const parentName = `Office ${suffix}`;
  const childName = `Stationery ${suffix}`;
  const period = { fromDate: '2025-01-01', toDate: '2025-12-31' };

  /**
   * Creates an expense account, optionally under a parent account.
   */
  const createExpenseAccount = async (
    name: string,
    parentAccountId?: number,
  ): Promise<number> => {
    const res = await request(app.getHttpServer())
      .post('/accounts')
      .set(authHeaders())
      .send({
        name,
        accountType: 'expense',
        code: faker.string.alphanumeric(6).toUpperCase(),
        ...(parentAccountId ? { parentAccountId } : {}),
      })
      .expect(201);

    return res.body.id;
  };

  /**
   * Requests the report as CSV and returns the cells of the rows that name one
   * of the test accounts, without the label indentation.
   */
  const fetchTestAccountRows = async (path: string): Promise<string[][]> => {
    const res = await request(app.getHttpServer())
      .get(path)
      .query(period)
      .set({ ...authHeaders(), Accept: 'application/csv' })
      .expect(200);
    const workbook = read(res.text, { type: 'string', raw: true });
    const rows = utils.sheet_to_json<string[]>(
      workbook.Sheets[workbook.SheetNames[0]],
      { header: 1, defval: '' },
    );

    return rows
      .map(
        /**
         * Trims the indentation from the row label.
         */
        ([label, ...cells]) => [label.trim(), ...cells],
      )
      .filter(
        /**
         * Keeps only the rows that name one of the test accounts.
         */
        ([label]) => label.includes(suffix),
      );
  };

  /**
   * Posts 50.00 to a new parent expense account and 100.00 to its sub-account.
   */
  beforeAll(async () => {
    await cancelTransactionsLock();
    const parentId = await createExpenseAccount(parentName);
    const childId = await createExpenseAccount(childName, parentId);

    await request(app.getHttpServer())
      .post('/manual-journals')
      .set(authHeaders())
      .send({
        date: '2025-06-01',
        reference: faker.string.uuid(),
        journalNumber: faker.string.uuid(),
        publish: true,
        entries: [
          { index: 1, debit: 50, credit: 0, accountId: parentId },
          { index: 2, debit: 100, credit: 0, accountId: childId },
          { index: 3, debit: 0, credit: 150, accountId: 1004 },
        ],
      })
      .expect(201);
  });

  /** The parent account total appears once, in its closing total row. */
  it('profit/loss CSV shows a parent account total once', async () => {
    const rows = await fetchTestAccountRows('/reports/profit-loss-sheet');

    expect(rows).toEqual([
      [parentName, ''],
      [childName, expect.stringMatching(/\b100\.00$/)],
      [`Total ${parentName}`, expect.stringMatching(/\b150\.00$/)],
    ]);
  });

  /** Each account balance appears in its closing rows, not beside its name. */
  it('general ledger CSV shows the account balances only in closing rows', async () => {
    const rows = await fetchTestAccountRows('/reports/general-ledger');
    const balances = rows.map(
      /**
       * Picks the label and the last cell of the row.
       */
      (cells) => [cells[0], cells[cells.length - 1]],
    );

    expect(balances).toEqual([
      [parentName, ''],
      [`Closing balance for ${parentName}`, expect.stringMatching(/\b50\.00$/)],
      [childName, ''],
      [`Closing balance for ${childName}`, expect.stringMatching(/\b100\.00$/)],
      [
        `Closing Balance for ${parentName} with sub-accounts`,
        expect.stringMatching(/\b150\.00$/),
      ],
    ]);
  });
});
