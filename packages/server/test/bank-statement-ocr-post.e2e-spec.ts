import { getQueueToken } from '@nestjs/bullmq';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Job, Queue } from 'bullmq';
import type { Knex } from 'knex';
import request = require('supertest');
import { events } from '@/common/events/events';
import { Account } from '@/modules/Accounts/models/Account.model';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { CreateUncategorizedTransactionService } from '@/modules/BankingCategorize/commands/CreateUncategorizedTransaction.service';
import {
  RecognizeUncategorizedTransactionsJob,
  RecognizeUncategorizedTransactionsQueue,
} from '@/modules/BankingTranasctionsRegonize/_types';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { DecrementUncategorizedTransactionOnCategorizeSubscriber } from '@/modules/BankingTransactions/subscribers/DecrementUncategorizedTransactionOnCategorize';
import { BankStatementStorageService } from '@/modules/BankStatementOCRImport/BankStatementStorage.service';
import { BankStatementProcessor } from '@/modules/BankStatementOCRImport/jobs/BankStatement.processor';
import {
  statementQueue,
  type StatementJob,
} from '@/modules/BankStatementOCRImport/jobs/BankStatementJobs';
import {
  BankStatementImport,
  BankStatementImportStatus,
} from '@/modules/BankStatementOCRImport/models/BankStatementImport';
import { BankStatementImportRow } from '@/modules/BankStatementOCRImport/models/BankStatementImportRow';
import { authHeaders } from './_utils/gl';
import { createBankAccount, getTenantDb, post } from './_utils/reconciliation';
import { app, authenticatedUserId, orgainzationId } from './init-app-test';

const date = '2026-01-19';
type ReviewRow = Partial<BankStatementImportRow>;

/** Posts reviewed statements to an isolated tenant bank without contacting external services. */
describe('Bank statement posting', () => {
  let db: Knex;
  let bank: Account;
  let draft: BankStatementImport;
  let storage: BankStatementStorageService;
  let queueStatement: jest.SpiedFunction<Queue<StatementJob>['add']>;
  let recognize: jest.SpiedFunction<Queue['add']>;
  const committed = jest.fn();

  /** Observes the real import event and the bank rule subscriber in the seeded application. */
  beforeAll(async () => {
    db = await getTenantDb();
    app.get(EventEmitter2).on(events.import.onImportCommitted, committed);
  });

  /** Allocates a clean bank and intercepts all storage and queue requests. */
  beforeEach(async () => {
    bank = await Account.query(db)
      .findById(await createBankAccount())
      .throwIfNotFound();
    storage = app.get(BankStatementStorageService);
    jest.spyOn(storage, 'remove').mockResolvedValue(undefined);
    jest.spyOn(storage, 'read').mockRejectedValue(new Error('Unexpected read'));
    const queue = app.get<Queue>(
      getQueueToken(RecognizeUncategorizedTransactionsQueue),
    );
    recognize = jest.spyOn(queue, 'add').mockResolvedValue(undefined);
    queueStatement = jest
      .spyOn(app.get<Queue<StatementJob>>(getQueueToken(statementQueue)), 'add')
      .mockResolvedValue(undefined);
    committed.mockClear();
  });

  /** Removes drafts, feed rows and the bank created for this scenario. */
  afterEach(async () => {
    jest.restoreAllMocks();
    if (!bank) return;
    await BankStatementImport.query(db).where({ accountId: bank.id }).delete();
    await feed().delete();
    await deleteBank(bank.id);
    bank = undefined;
  });

  /** Detaches the test listener without changing any application listeners. */
  afterAll(() => {
    app.get(EventEmitter2).off(events.import.onImportCommitted, committed);
  });

  /** Removes an isolated bank through the authenticated account API. */
  function deleteBank(id: number) {
    return request(app.getHttpServer())
      .delete('/accounts/' + id)
      .set(authHeaders())
      .expect(200);
  }

  /** Seeds only review data so the tests cover posting independently of OCR. */
  async function ready(
    rows: ReviewRow[],
    fields: Partial<BankStatementImport> = {},
  ) {
    draft = await BankStatementImport.query(db).insertAndFetch({
      accountId: bank.id,
      userId: authenticatedUserId,
      currencyCode: bank.currencyCode,
      status: BankStatementImportStatus.Ready,
      revision: 1,
      rowCount: rows.length,
      fileName: 'statement.pdf',
      fileKey: storage.createKey(orgainzationId),
      fileHash: 'a'.repeat(64),
      mimeType: 'application/pdf',
      expiresAt: new Date(Date.now() + 3600_000),
      ...fields,
    });
    const saved: BankStatementImportRow[] = [];
    for (const row of rows) {
      saved.push(
        await BankStatementImportRow.query(db).insertAndFetch({
          importId: draft.id,
          rowIndex: saved.length,
          date,
          description: 'Transfer',
          issues: [],
          rawData: { amount: row.amount?.toString() ?? null },
          ...row,
        }),
      );
    }
    return saved;
  }

  /** Scopes every request to the active bank unless testing account isolation. */
  function path(accountId = bank.id) {
    return `/banking/accounts/${accountId}/statement-imports/${draft.id}`;
  }

  /** Reads a draft resource with the authenticated tenant headers. */
  function get(suffix: string) {
    return request(app.getHttpServer())
      .get(path() + suffix)
      .set(authHeaders());
  }

  /** Applies corrections to a specific draft revision through the public review API. */
  function edit(rows: object[], revision = 1) {
    return request(app.getHttpServer())
      .patch(path() + '/rows')
      .set(authHeaders())
      .send({ revision, rows });
  }

  /** Restricts direct database checks to this scenario's private bank. */
  function feed() {
    return UncategorizedBankTransaction.query(db).where({ accountId: bank.id });
  }

  /** Checks the feed badge separately from the untouched ledger and bank balances. */
  async function expectBank(count: number) {
    expect(await Account.query(db).findById(bank.id)).toMatchObject({
      uncategorizedTransactions: count,
      amount: bank.amount,
      bankBalance: bank.bankBalance,
    });
    expect(
      await AccountTransaction.query(db).where({ accountId: bank.id }),
    ).toHaveLength(0);
  }

  /** Checks that a rejected submission retains the draft without any side effects. */
  async function expectUnposted() {
    expect(await feed()).toHaveLength(0);
    await expectBank(0);
    expect(
      await BankStatementImport.query(db).findById(draft.id),
    ).toMatchObject({
      status: 'ready',
      revision: 1,
      batch: null,
      posting: null,
      fileKey: draft.fileKey,
    });
    expect(
      await BankStatementImportRow.query(db)
        .where({ importId: draft.id })
        .whereNotNull('transactionId'),
    ).toHaveLength(0);
    expect(committed).not.toHaveBeenCalled();
    expect(recognize).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  }

  /** Verifies exactly one committed batch and the persisted receipt across racing submissions. */
  it('posts corrected and included rows once across concurrent requests and replay', async () => {
    const [deposit, fee, skipped] = await ready(
      [{ amount: 100.125 }, { amount: -90 }, { amount: 7.5 }],
      { openingBalance: 500, closingBalance: 598.5 },
    );
    await edit([
      {
        id: fee.id,
        amount: -9.125,
        description: 'Bank fee',
        reference_no: '009',
      },
      { id: skipped.id, is_excluded: true },
    ]).expect(200);
    const review = await get('/rows').expect(200);
    expect(review.body.revision).toBe(2);
    expect(review.body.summary).toMatchObject({
      selected_count: 2,
      skipped_count: 1,
      total_deposits: 100.125,
      total_withdrawals: 9.125,
      balance_difference: 0,
      can_post: true,
    });
    const endpoint = path() + '/post';
    await post(endpoint, { revision: 1 }).expect(409);
    let statusAtRelease: BankStatementImportStatus;
    jest.mocked(storage.remove).mockImplementationOnce(
      /** Observe the committed draft on a separate connection when removal starts. */
      async () => {
        statusAtRelease = (
          await BankStatementImport.query(db).findById(draft.id)
        ).status;
      },
    );
    const [first, second] = await Promise.all([
      post(endpoint, { revision: 2 }).expect(200),
      post(endpoint, { revision: 2 }).expect(200),
    ]);
    const receipt = first.body;
    expect(second.body).toEqual(receipt);
    expect((await post(endpoint, { revision: 2 }).expect(200)).body).toEqual(
      receipt,
    );
    const transactions = await feed().orderBy('id');
    expect(transactions).toMatchObject([
      {
        date,
        amount: 100.125,
        currencyCode: bank.currencyCode,
        batch: receipt.batch,
      },
      {
        date,
        amount: -9.125,
        description: 'Bank fee',
        referenceNo: '009',
        batch: receipt.batch,
      },
    ]);
    expect(receipt).toMatchObject({
      id: draft.id,
      status: 'posted',
      batch: expect.stringMatching(/\S/),
      posted_count: 2,
      skipped_count: 1,
      total_deposits: 100.125,
      total_withdrawals: 9.125,
      transactions: [
        { row_id: deposit.id, transaction_id: transactions[0].id },
        { row_id: fee.id, transaction_id: transactions[1].id },
      ],
    });
    expect(committed).toHaveBeenCalledTimes(1);
    expect(recognize).toHaveBeenCalledTimes(1);
    expect(recognize).toHaveBeenCalledWith(
      RecognizeUncategorizedTransactionsJob,
      {
        organizationId: orgainzationId,
        userId: authenticatedUserId,
        transactionsCriteria: { batch: receipt.batch },
      },
      expect.any(Object),
    );
    expect(storage.remove).toHaveBeenCalledTimes(1);
    expect(storage.remove).toHaveBeenCalledWith(draft.fileKey);
    expect(statusAtRelease).toBe('posted');
    await expectBank(2);

    await get('/document').expect(404);
    expect(storage.read).not.toHaveBeenCalled();
    await edit([{ id: fee.id, amount: 42 }], receipt.revision).expect(409);
    await request(app.getHttpServer())
      .delete(path())
      .set(authHeaders())
      .expect(409);
    await BankStatementImport.query(db).patchAndFetchById(draft.id, {
      expiresAt: new Date(Date.now() - 60_000),
    });
    await app.get(BankStatementProcessor).process({
      name: 'expire',
      data: {
        importId: draft.id,
        attempt: 1,
        userId: authenticatedUserId,
        organizationId: orgainzationId,
      },
    } as Job<StatementJob>);
    expect(
      await BankStatementImport.query(db).findById(draft.id),
    ).toBeUndefined();
    expect(await feed().orderBy('id')).toEqual(transactions);
    await expectBank(2);
  });

  /** Ensures a competing draft rechecks the feed after the first bank-level transaction commits. */
  it('posts only one of two identical drafts submitted concurrently', async () => {
    const rows = [{ amount: 31.25, referenceNo: 'TR-017' }];
    await ready(rows);
    const first = path();
    await ready(rows);
    const second = path();
    const [left, right] = await Promise.all([
      post(first + '/post', { revision: 1 }),
      post(second + '/post', { revision: 1 }),
    ]);
    expect([left.status, right.status].sort()).toEqual([200, 422]);
    const remaining = left.status === 422 ? first : second;
    const review = await request(app.getHttpServer())
      .get(remaining + '/rows')
      .set(authHeaders())
      .expect(200);
    expect(review.body.summary).toMatchObject({
      duplicate_count: 1,
      selected_count: 0,
      can_post: false,
    });
    expect(await feed()).toMatchObject([
      { amount: 31.25, referenceNo: 'TR-017' },
    ]);
    await expectBank(1);
    expect(committed).toHaveBeenCalledTimes(1);
    expect(recognize).toHaveBeenCalledTimes(1);
    expect(storage.remove).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])(
    'skips duplicates unless explicitly confirmed (confirm one = %s)',
    /** Compares references first, falls back to normalized text and checks subsequent identical rows. */
    async (confirm) => {
      const existing = await UncategorizedBankTransaction.query(
        db,
      ).insertAndFetch({
        accountId: bank.id,
        date,
        amount: -5,
        currencyCode: bank.currencyCode,
        referenceNo: 'A01',
        description: 'Service fee',
      });
      await Account.query(db)
        .findById(bank.id)
        .increment('uncategorizedTransactions', 1);
      const [byRef, distinct, , first] = await ready([
        { amount: -5, description: 'Different label', referenceNo: 'A01' },
        { amount: -5, description: 'Service fee', referenceNo: 'B02' },
        { amount: -5, description: '  SERVICE   fee ' },
        { amount: 5, description: 'Service fee', referenceNo: 'A01' },
        { amount: 5, description: 'Service fee', referenceNo: 'A01' },
      ]);
      const { body } = await get('/rows').expect(200);
      const duplicate = {
        is_duplicate: true,
        is_selected: false,
        warnings: expect.any(Array),
      };
      const selected = {
        is_duplicate: false,
        is_selected: true,
        validation_errors: [],
      };
      expect(body.rows).toMatchObject([
        duplicate,
        selected,
        duplicate,
        selected,
        duplicate,
      ]);
      expect(body.summary).toMatchObject({
        duplicate_count: 3,
        selected_count: 2,
      });
      const result = await post(path() + '/post', {
        revision: 1,
        ...(confirm && { confirmed_duplicate_row_ids: [byRef.id] }),
      }).expect(200);
      const posted = confirm ? [byRef, distinct, first] : [distinct, first];
      expect(result.body.posted_count).toBe(posted.length);
      expect(result.body.skipped_count).toBe(5 - posted.length);
      expect(result.body.transactions).toMatchObject(
        posted.map(
          /** Check the exact source rows admitted by this confirmation. */
          (row) => ({ row_id: row.id }),
        ),
      );
      await post(path() + '/post', {
        revision: 1,
        confirmed_duplicate_row_ids: confirm ? [] : [byRef.id],
      }).expect(409);
      expect(committed).toHaveBeenCalledTimes(1);
      expect(recognize).toHaveBeenCalledTimes(1);
      expect(await feed()).toHaveLength(posted.length + 1);
      expect(await feed().findById(existing.id)).toEqual(existing);
      await expectBank(posted.length + 1);
    },
  );

  /** Refuses to write the statement through another active bank's URL. */
  it('hides the draft from a different bank', async () => {
    await ready([{ amount: 25 }]);
    const other = await createBankAccount();
    try {
      await post(path(other) + '/post', { revision: 1 }).expect(404);
      await expectUnposted();
    } finally {
      await deleteBank(other);
    }
  });

  it.each(['currency mismatch', 'missing amount', 'no selected rows'])(
    'rejects %s without modifying the draft',
    /** Verifies the same blocking checks on the review and post endpoints. */
    async (scenario) => {
      const foreign = bank.currencyCode === 'USD' ? 'EUR' : 'USD';
      await ready(
        [
          {
            amount: scenario === 'missing amount' ? null : 20,
            isExcluded: scenario === 'no selected rows',
          },
        ],
        {
          currencyCode:
            scenario === 'currency mismatch' ? foreign : bank.currencyCode,
        },
      );
      const { body } = await get('/rows').expect(200);
      expect(body.summary.can_post).toBe(false);
      if (scenario === 'missing amount') {
        expect(body.rows[0].validation_errors.length).toBeGreaterThan(0);
      }
      await post(path() + '/post', { revision: 1 }).expect(422);
      await expectUnposted();
    },
  );

  /** Fails the second insert after the real first write and its account count update. */
  it('rolls back every change and suppresses import events on a partial write failure', async () => {
    await ready([{ amount: 12 }, { amount: -3 }]);
    const writer = app.get(CreateUncategorizedTransactionService);
    const create = writer.create.bind(writer);
    const writes = jest
      .spyOn(writer, 'create')
      .mockImplementationOnce(create)
      .mockRejectedValueOnce(new Error('sensitive database detail'));
    const response = await post(path() + '/post', { revision: 1 }).expect(500);
    expect(response.text).not.toContain('sensitive database detail');
    expect(writes).toHaveBeenCalledTimes(2);
    await expectUnposted();
  });

  /** A rollback can remove receipt columns while preserving the posted status and bank feed. */
  it('refuses to repost a statement whose receipt was removed', async () => {
    await ready([{ amount: 11 }], { status: BankStatementImportStatus.Posted });
    await post(path() + '/post', { revision: 1 }).expect(409);
    expect(await feed()).toHaveLength(0);
    expect(committed).not.toHaveBeenCalled();
  });

  /** Refuse client-provided transaction data and confirmations for unrelated rows. */
  it('accepts only the stored selection and valid duplicate confirmations', async () => {
    const [row] = await ready([{ amount: 34.2 }]);
    const endpoint = path() + '/post';
    await post(endpoint, {
      revision: 1,
      rows: [{ id: row.id, amount: 50 }],
    }).expect(400);
    await post(endpoint, {
      revision: 1,
      confirmed_duplicate_row_ids: [null],
    }).expect(400);
    const rejected = await post(endpoint, {
      revision: 1,
      confirmed_duplicate_row_ids: [row.id],
    }).expect(422);
    expect(rejected.body.errors).toContain('INVALID_DUPLICATE_CONFIRMATION');
    await expectUnposted();
  });

  /** Enforce the account counter as part of the feed write transaction. */
  it('rolls back the feed when its counter update fails', async () => {
    await ready([{ amount: 40 }]);
    jest
      .spyOn(
        app.get(DecrementUncategorizedTransactionOnCategorizeSubscriber),
        'incrementUncategoirzedTransactionsOnCreated',
      )
      .mockRejectedValueOnce(new Error('Counter update failed.'));
    await post(path() + '/post', { revision: 1 }).expect(500);
    await expectUnposted();
  });

  /** Keep the original inaccessible while the cleanup worker retries a failed deletion. */
  it('returns the same receipt when storage is temporarily unavailable', async () => {
    await ready([{ amount: 20 }]);
    jest
      .mocked(storage.remove)
      .mockRejectedValueOnce(new Error('Storage unavailable.'));
    const endpoint = path() + '/post';
    const first = await post(endpoint, { revision: 1 }).expect(200);
    await get('/document').expect(404);
    expect(queueStatement).toHaveBeenCalledTimes(1);
    const [name, data] = queueStatement.mock.calls[0];
    expect(name).toBe('cleanup');
    await app
      .get(BankStatementProcessor)
      .process({ name, data } as Job<StatementJob>);
    expect(
      (await BankStatementImport.query(db).findById(draft.id)).fileKey,
    ).toBeNull();
    expect((await post(endpoint, { revision: 1 }).expect(200)).body).toEqual(
      first.body,
    );
    expect(await feed()).toHaveLength(1);
    expect(recognize).toHaveBeenCalledTimes(1);
    expect(storage.remove).toHaveBeenCalledTimes(2);
  });
});
