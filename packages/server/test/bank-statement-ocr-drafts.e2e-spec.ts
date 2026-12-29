import { getQueueToken } from '@nestjs/bullmq';
import type { Job, Queue } from 'bullmq';
import type { Knex } from 'knex';
import request = require('supertest');
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { Account } from '@/modules/Accounts/models/Account.model';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import {
  statementConfig,
  type StatementConfig,
} from '@/modules/BankStatementOCRImport/BankStatementOCRImport.config';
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
import { LlamaExtractProvider } from '@/modules/BankStatementOCRImport/providers/LlamaExtract.provider';
import { authHeaders } from './_utils/gl';
import { createBankAccount, getTenantDb } from './_utils/reconciliation';
import { app, orgainzationId } from './init-app-test';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

/** Exercises draft requests and worker transitions against the authenticated tenant. */
describe('Bank statement drafts', () => {
  let db: Knex;
  let config: StatementConfig;
  let wasEnabled: boolean;
  let provider: LlamaExtractProvider;
  let storage: BankStatementStorageService;
  let worker: BankStatementProcessor;
  let enqueue: jest.SpiedFunction<Queue<StatementJob>['add']>;
  let accountId: number;
  let otherAccountId: number;
  let draftId: number;
  const createdAccounts: number[] = [];

  /** Reuses existing active banks and creates only the extra accounts needed for isolation. */
  beforeAll(async () => {
    db = await getTenantDb();
    const banks = await Account.query(db)
      .select('id')
      .where({ accountType: ACCOUNT_TYPE.BANK, active: true })
      .limit(2);
    while (banks.length + createdAccounts.length < 2) {
      createdAccounts.push(await createBankAccount());
    }
    accountId = banks[0]?.id ?? createdAccounts[0];
    otherAccountId = banks[1]?.id ?? createdAccounts.at(-1);

    config = app.get(statementConfig.KEY);
    wasEnabled = config.enabled;
    config.enabled = true;
    worker = app.get(BankStatementProcessor);
    const queue = app.get<Queue<StatementJob>>(getQueueToken(statementQueue));
    enqueue = jest.spyOn(queue, 'add').mockResolvedValue(undefined);
    storage = app.get(BankStatementStorageService);
    jest.spyOn(storage, 'upload').mockResolvedValue(undefined);
    jest.spyOn(storage, 'read').mockResolvedValue(png);
    jest.spyOn(storage, 'remove').mockResolvedValue(undefined);
    provider = app.get(LlamaExtractProvider);
    jest.spyOn(provider, 'release').mockResolvedValue(true);
    jest.spyOn(provider, 'extract').mockImplementation(extract);
  });

  /** Records new provider identifiers or resumes the extraction already on the draft. */
  const extract: LlamaExtractProvider['extract'] = async (
    _file,
    _signal,
    lifecycle,
  ) => {
    if (!lifecycle.fileId) await lifecycle.onFile('file-private');
    if (!lifecycle.jobId) await lifecycle.onJob('job-private');
    return {
      statement: {
        bankName: 'Example Bank',
        currency: 'USD',
        statementStartDate: '2026-01-01',
        statementEndDate: '2026-01-31',
        openingBalance: '100.00',
        closingBalance: '87.50',
        transactions: [
          {
            date: '2026-01-19',
            description: 'Service fee',
            referenceNo: '001',
            deposit: null,
            withdrawal: '12.50',
            credit: null,
            debit: null,
            amount: null,
            balance: '87.50',
          },
        ],
      },
      sources: [{ pageNumber: 1, confidence: 0.95 }],
      usage: null,
    };
  };

  /** Cleans up a remaining draft and its cascading rows even if an assertion fails. */
  afterEach(async () => {
    if (draftId) await BankStatementImport.query(db).deleteById(draftId);
    draftId = undefined;
    jest.clearAllMocks();
  });

  /** Restores the application's configuration and removes only banks created by this suite. */
  afterAll(async () => {
    jest.restoreAllMocks();
    if (config) config.enabled = wasEnabled;
    for (const id of createdAccounts) {
      await request(app.getHttpServer())
        .delete('/accounts/' + id)
        .set(authHeaders())
        .expect(200);
    }
  });

  /** Targets the selected bank's statement imports. */
  function collection(id = accountId): string {
    return `/banking/accounts/${id}/statement-imports`;
  }

  /** Retrieves a resource using the seeded tenant's credentials. */
  function get(path: string) {
    return request(app.getHttpServer()).get(path).set(authHeaders());
  }

  /** Starts a scan without submitting the queued job to Redis. */
  async function upload(): Promise<string> {
    const { body } = await request(app.getHttpServer())
      .post(collection())
      .set(authHeaders())
      .attach('file', png, 'statement.png')
      .expect(202);
    draftId = body.id;
    expect(body).toMatchObject({
      id: expect.any(Number),
      account_id: accountId,
      status: 'queued',
      revision: 1,
    });
    expect(provider.extract).not.toHaveBeenCalled();
    return collection() + '/' + draftId;
  }

  /** Builds a worker job from the latest queued identifiers and checks the payload for private data. */
  function job(name: 'scan' | 'expire'): Job<StatementJob> {
    const call = enqueue.mock.calls
      .filter(
        /** Selects the requested transition independently of any cleanup jobs. */
        ([kind]) => kind === name,
      )
      .at(-1);
    expect(call).toBeDefined();
    const [, data] = call;
    expect(data).toEqual({
      organizationId: orgainzationId,
      userId: expect.any(Number),
      importId: draftId,
      attempt: expect.any(Number),
    });
    return { name, data } as Job<StatementJob>;
  }

  /** Simulates worker redelivery after submitting a file with or without a recorded job ID. */
  async function redeliver(
    scan: Job<StatementJob>,
    providerJobId: string | null,
  ) {
    await BankStatementImport.query(db).patchAndFetchById(draftId, {
      status: BankStatementImportStatus.Scanning,
      submittedAt: new Date(),
      providerFileId: 'file-saved',
      providerJobId,
    });
    scan.attemptsStarted = 2;
    await worker.process(scan);
  }

  /** Verifies removal of the source object, the draft and its review evidence. */
  async function expectRemoved(path: string) {
    await get(path).expect(404);
    const [key] = jest.mocked(storage.upload).mock.calls[0];
    expect(storage.remove).toHaveBeenCalledWith(key);
    expect(
      await BankStatementImport.query(db).findById(draftId),
    ).toBeUndefined();
    expect(
      await BankStatementImportRow.query(db).where({ importId: draftId }),
    ).toHaveLength(0);
  }

  /** Counts imported bank feed entries separately from drafts. */
  function feedCount() {
    return UncategorizedBankTransaction.query(db)
      .where({ accountId })
      .resultSize();
  }

  /** Checks the full review path, including a missed row and a conflicting browser session. */
  it('saves review edits without replacing the original cells or posting transactions', async () => {
    const before = await feedCount();
    const path = await upload();
    const queued = await get(path).expect(200);
    expect(queued.body.status).toBe('queued');
    expect(queued.body).not.toHaveProperty('file_key');
    expect(queued.body).not.toHaveProperty('file_hash');
    await get(path + '/rows').expect(409);
    const list = await get(collection()).expect(200);
    expect(list.body).toContainEqual(expect.objectContaining({ id: draftId }));

    const scan = job('scan');
    jest.mocked(provider.release).mockResolvedValueOnce(false);
    await expect(worker.process(scan)).rejects.toThrow(
      'Bank statement processing failed.',
    );
    expect((await get(path).expect(200)).body.status).toBe('ready');
    await worker.process(scan);
    expect(provider.extract).toHaveBeenCalledTimes(1);
    expect(provider.release).toHaveBeenCalledTimes(2);
    expect(provider.release).toHaveBeenCalledWith(
      'file-private',
      'job-private',
      false,
    );
    const ready = await get(path).expect(200);
    expect(ready.body).toMatchObject({ status: 'ready', row_count: 1 });
    expect(ready.body).not.toHaveProperty('provider_job_id');
    expect(ready.body).not.toHaveProperty('provider_file_id');
    const document = await get(path + '/document')
      .expect('Content-Type', /image\/png/)
      .expect(200);
    expect(document.body).toEqual(png);

    const rowsPath = path + '/rows';
    const { body } = await get(rowsPath).expect(200);
    expect(body.revision).toBe(ready.body.revision);
    expect(body.rows).toMatchObject([
      {
        id: expect.any(Number),
        row_index: expect.any(Number),
        amount: -12.5,
        raw_data: { withdrawal: '12.50' },
        is_excluded: false,
        page_number: 1,
        confidence: 0.95,
      },
    ]);
    const [original] = body.rows;
    await request(app.getHttpServer())
      .patch(rowsPath)
      .set(authHeaders())
      .send({
        revision: body.revision,
        rows: [{ id: original.id, raw_data: { withdrawal: '7.00' } }],
      })
      .expect(400);
    const edit = {
      revision: body.revision,
      rows: [
        { id: original.id, amount: -12.125, is_excluded: true },
        { date: '2026-01-20', description: 'Missed refund', amount: 7.5 },
      ],
    };
    const saved = await request(app.getHttpServer())
      .patch(rowsPath)
      .set(authHeaders())
      .send(edit)
      .expect(200);
    expect(saved.body.revision).toBe(body.revision + 1);
    expect(saved.body.rows).toMatchObject([
      {
        id: original.id,
        amount: -12.125,
        is_excluded: true,
        raw_data: original.raw_data,
      },
      {
        row_index: original.row_index + 1,
        amount: 7.5,
        description: 'Missed refund',
      },
    ]);
    await request(app.getHttpServer())
      .patch(rowsPath)
      .set(authHeaders())
      .send(edit)
      .expect(409);
    expect((await get(rowsPath).expect(200)).body).toEqual(saved.body);
    expect(await feedCount()).toBe(before);
    await request(app.getHttpServer())
      .delete(path)
      .set(authHeaders())
      .expect(204);
    await expectRemoved(path);
  });

  /** Protects provider details and requires explicit confirmation to repeat an uncertain submission. */
  it('reports a safe failure and avoids resubmitting until the user retries', async () => {
    const path = await upload();
    jest
      .mocked(provider.extract)
      .mockRejectedValueOnce(new Error('private provider details'));
    const first = job('scan');
    await worker.process(first);
    const failed = await get(path).expect(200);
    expect(failed.body.status).toBe('failed');
    expect(failed.body.error_code).toBe('SCAN_FAILED');
    expect(failed.body.error_message).toEqual(expect.any(String));
    expect(failed.text).not.toContain('private provider details');
    const retried = await request(app.getHttpServer())
      .post(path + '/retry')
      .set(authHeaders())
      .expect(202);
    expect(retried.body).toMatchObject({
      id: draftId,
      status: 'queued',
      error_code: null,
      error_message: null,
    });
    const second = job('scan');
    expect(second.data.attempt).toBe(first.data.attempt + 1);
    await redeliver(second, null);
    expect((await get(path).expect(200)).body.status).toBe('failed');
    expect(provider.extract).toHaveBeenCalledTimes(1);
    expect(storage.read).toHaveBeenCalledTimes(1);
    await request(app.getHttpServer())
      .post(path + '/retry')
      .set(authHeaders())
      .expect(202);
    const third = job('scan');
    expect(third.data.attempt).toBe(second.data.attempt + 1);
    await worker.process(third);
    expect((await get(path).expect(200)).body).toMatchObject({
      status: 'ready',
      row_count: 1,
    });
    expect(storage.upload).toHaveBeenCalledTimes(1);
    expect(provider.extract).toHaveBeenCalledTimes(2);
    await request(app.getHttpServer())
      .post(path + '/retry')
      .set(authHeaders())
      .expect(409);
  });

  /** Leaves no partially saved rows or indefinitely scanning draft on a persistent write failure. */
  it('rolls back failed writes and retries the existing provider job before reporting failure', async () => {
    const path = await upload();
    const scan = job('scan');
    scan.opts = { attempts: 2 };
    scan.attemptsMade = 0;
    const insert = jest
      .spyOn(BankStatementImportRow.prototype, '$beforeInsert')
      .mockImplementation(
        /** Simulate a database failure after updating the statement summary. */
        () => {
          throw new Error('private row details');
        },
      );
    try {
      await expect(worker.process(scan)).rejects.toThrow(
        'Bank statement processing failed.',
      );
      expect((await get(path).expect(200)).body).toMatchObject({
        status: 'scanning',
        row_count: 0,
      });
      expect(provider.release).not.toHaveBeenCalled();
      scan.attemptsMade = 1;
      scan.attemptsStarted = 2;
      await worker.process(scan);
    } finally {
      insert.mockRestore();
    }
    const failed = await get(path).expect(200);
    expect(failed.body).toMatchObject({
      status: 'failed',
      error_code: 'SAVE_SCAN_FAILED',
      row_count: 0,
    });
    expect(failed.text).not.toContain('private row details');
    expect(storage.read).toHaveBeenCalledTimes(1);
    expect(provider.extract).toHaveBeenLastCalledWith(
      expect.anything(),
      undefined,
      expect.objectContaining({ jobId: 'job-private' }),
    );
    expect(provider.release).toHaveBeenCalledWith(
      'file-private',
      'job-private',
      true,
    );
    expect(
      await BankStatementImportRow.query(db).where({ importId: draftId }),
    ).toHaveLength(0);
  });

  /** Verifies that an unowned statement cannot be read or deleted. */
  async function expectHidden(path: string) {
    await get(path).expect(404);
    await get(path + '/document').expect(404);
    await get(path + '/rows').expect(404);
    await request(app.getHttpServer())
      .delete(path)
      .set(authHeaders())
      .expect(404);
    expect(storage.read).not.toHaveBeenCalled();
  }

  /** Checks account and user ownership before discarding a late result from a cancelled scan. */
  it('limits access to the uploader and does not restore a cancelled scan', async () => {
    const path = await upload();
    const scan = job('scan');
    await expectHidden(collection(otherAccountId) + '/' + draftId);
    const { userId } = scan.data;
    await BankStatementImport.query(db).patchAndFetchById(draftId, {
      userId: userId + 1,
    });
    await expectHidden(path);
    expect((await get(collection()).expect(200)).body).not.toContainEqual(
      expect.objectContaining({ id: draftId }),
    );
    await worker.process(scan);
    expect(provider.extract).not.toHaveBeenCalled();
    await BankStatementImport.query(db).patchAndFetchById(draftId, { userId });

    let cancellationStatus: number;
    jest.mocked(provider.extract).mockImplementationOnce(
      /** Cancels after the provider job is recorded but before delivering its result. */
      async (...args) => {
        const result = await extract(...args);
        const cancellation = await request(app.getHttpServer())
          .delete(path)
          .set(authHeaders());
        cancellationStatus = cancellation.status;
        return result;
      },
    );
    await worker.process(scan);
    await worker.process(scan);
    expect(cancellationStatus).toBe(204);
    expect(provider.extract).toHaveBeenCalledTimes(1);
    expect(provider.release).toHaveBeenCalledWith(
      'file-private',
      'job-private',
      true,
    );
    await expectRemoved(path);
  });

  /** Resumes polling from a saved provider job and ages only this draft for the expiry worker. */
  it('resumes a submitted scan without reading the file again and expires the draft', async () => {
    const path = await upload();
    await redeliver(job('scan'), 'job-saved');
    expect(storage.read).not.toHaveBeenCalled();
    expect(provider.extract).toHaveBeenCalledWith(
      expect.objectContaining({ buffer: Buffer.alloc(0) }),
      undefined,
      expect.objectContaining({ fileId: 'file-saved', jobId: 'job-saved' }),
    );
    expect(provider.release).toHaveBeenCalledWith(
      'file-saved',
      'job-saved',
      false,
    );
    expect((await get(path).expect(200)).body.status).toBe('ready');
    await BankStatementImport.query(db).patchAndFetchById(draftId, {
      expiresAt: new Date(Date.now() - 60_000),
    });
    await worker.process(job('expire'));
    await expectRemoved(path);
  });
});
