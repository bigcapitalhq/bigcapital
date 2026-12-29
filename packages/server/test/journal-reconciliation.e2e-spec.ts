import { randomUUID } from 'node:crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import request = require('supertest');
import { events } from '@/common/events/events';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { BankReconciliation } from '@/modules/BankingReconciliation/models/BankReconciliation';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { ManualJournal } from '@/modules/ManualJournals/models/ManualJournal';
import { authHeaders } from './_utils/gl';
import {
  createBankAccount,
  expectLocked,
  getTenantDb,
  post,
  reconcileEntry,
  undoReconciliation,
} from './_utils/reconciliation';
import { app } from './init-app-test';

/** Clears one of two credits to the same bank in a split journal. */
describe('Partially reconciled manual journals (e2e)', () => {
  const date = '2034-03-11';
  const path = '/manual-journals';
  let db: Knex;
  let bankId: number;
  let journalId: number;
  let reconciliationId: number;

  /**
   * Keeps the cleared credit fixed while changing the remaining allocation.
   */
  const journal = (extra = 28) => ({
    date,
    publish: true,
    reference: 'Split withdrawal',
    entries: [
      { index: 1, accountId: 1021, debit: 72 + extra, credit: 0 },
      { index: 2, accountId: bankId, debit: 0, credit: 72 },
      { index: 3, accountId: bankId, debit: 0, credit: extra },
    ],
  });

  /**
   * Posts a new balanced journal to the same bank.
   */
  const create = async () => {
    const result = await post(path, {
      ...journal(),
      journalNumber: randomUUID(),
    }).expect(201);
    return result.body.id;
  };

  /**
   * Sends a complete journal replacement as the editor does.
   */
  const edit = (body: object) =>
    request(app.getHttpServer())
      .put(`${path}/${journalId}`)
      .set(authHeaders())
      .send(body);

  /**
   * Deletes a journal through the normal command.
   */
  const remove = (id: number) =>
    request(app.getHttpServer()).delete(`${path}/${id}`).set(authHeaders());

  /**
   * Reads both sides of the original reconciliation link and the account balance.
   */
  const state = async () => ({
    journal: await ManualJournal.query(db)
      .findById(journalId)
      .withGraphFetched('entries.trackingCategories'),
    ledger: await AccountTransaction.query(db)
      .where({ referenceType: 'Journal', referenceId: journalId })
      .orderBy('index'),
    links: await db('bank_reconciliation_transactions').where({
      reconciliationId,
    }),
    balance: Number(
      (await db('accounts').where({ id: bankId }).first('amount')).amount,
    ),
  });

  /** Resolves the signed-in tenant and an isolated bank account. */
  beforeAll(async () => {
    db = await getTenantDb();
    bankId = await createBankAccount();
  });

  /** Finishes a statement that leaves the other bank credit outstanding. */
  beforeEach(async () => {
    journalId = await create();
    reconciliationId = await reconcileEntry(
      bankId,
      date,
      -72,
      'Journal',
      journalId,
      2,
    );
  });

  /** Removes the fixture in dependency order, including after a rejected request. */
  afterEach(async () => {
    jest.restoreAllMocks();
    if (!bankId) return;
    await BankReconciliation.query(db).where({ accountId: bankId }).delete();
    const ids = await AccountTransaction.query(db)
      .where({ accountId: bankId, referenceType: 'Journal' })
      .distinct('referenceId');
    for (const row of ids) await remove(row.referenceId).expect(200);
  });

  /** Drops the account once the statements and postings are gone. */
  afterAll(async () => {
    if (bankId)
      await request(app.getHttpServer())
        .delete(`/accounts/${bankId}`)
        .set(authHeaders())
        .expect(200);
  });

  /** Checks that the bank register tracks each line independently, including after undo. */
  it('marks only the reconciled line of a split journal in All Transactions', async () => {
    /**
     * Reads the bank register for the isolated journal.
     */
    const getRegister = async () => {
      const response = await request(app.getHttpServer())
        .get('/banking/transactions')
        .query({ accountId: bankId })
        .set(authHeaders())
        .expect(200);
      return response.body.transactions;
    };

    const rows = await getRegister();
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual(
      expect.objectContaining({ withdrawal: 72, is_reconciled: true }),
    );
    expect(rows).toContainEqual(
      expect.objectContaining({ withdrawal: 28, is_reconciled: false }),
    );

    await undoReconciliation(reconciliationId);
    expect(await getRegister()).toMatchObject([
      { is_reconciled: false },
      { is_reconciled: false },
    ]);
  });

  /** Asserts that only the free portion moves, including after a row is removed. */
  it('edits, removes and adds uncleared lines while preserving the cleared source and GL IDs', async () => {
    const before = await state();
    const cleared = before.ledger[1];
    const source = before.journal.entries.find((entry) => entry.index === 2);
    expect(before.links).toMatchObject([{ accountTransactionId: cleared.id }]);

    await edit(journal(46)).expect(200);
    const changed = await state();
    expect(changed.balance).toBe(-118);
    expect(changed.journal.amount).toBe(118);
    expect(changed.journal.entries).toContainEqual(source);
    expect(changed.ledger).toMatchObject([
      { index: 1, debit: 118 },
      { index: 2, credit: 72 },
      { index: 3, credit: 46 },
    ]);
    expect(changed.ledger[1]).toEqual(cleared);
    expect(changed.links).toEqual(before.links);

    await edit({
      ...journal(),
      description: 'Reallocated',
      entries: [
        { index: 2, accountId: bankId, credit: 72, note: '' },
        { index: 4, accountId: 1020, debit: 72 },
      ],
    }).expect(200);
    const split = await state();
    expect(split.balance).toBe(-72);
    expect(split.journal.entries).toContainEqual(source);
    expect(split.ledger).toHaveLength(2);
    expect(split.ledger[0]).toEqual(cleared);
    expect(split.ledger[1]).toMatchObject({ accountId: 1020, debit: 72 });
    expect(split.links).toEqual(before.links);
  });

  /** Exercises attempts to modify or disguise the cleared posting. */
  it('rejects changes to a cleared line or shared posting fields before mutation', async () => {
    const saved = await state();
    const body = journal();
    const [debit, cleared, extra] = body.entries;
    const emit = jest.spyOn(app.get(EventEmitter2), 'emitAsync');
    for (const change of [
      {
        entries: [{ ...debit, debit: 101 }, { ...cleared, credit: 73 }, extra],
      },
      { entries: [debit, { ...cleared, accountId: 1020 }, extra] },
      { entries: [debit, { ...cleared, note: 'Changed' }, extra] },
      { entries: [debit, { ...cleared, index: 4 }, extra] },
      { entries: [debit, { ...extra, credit: 100 }] },
      { entries: [debit, cleared, { ...extra, index: 2 }] },
      { entries: [debit, { ...cleared, projectId: 123 }, extra] },
      {
        entries: [
          debit,
          { ...cleared, trackingCategories: [{ categoryId: 1, optionId: 1 }] },
          extra,
        ],
      },
      { date: '2034-03-12' },
      { journalNumber: 'Modified' },
      { currencyCode: 'EUR' },
      { basis: 'cash' },
      { exchangeRate: 2 },
      { reference: 'Changed' },
    ]) {
      await expectLocked(edit({ ...body, ...change }), reconciliationId);
    }
    expect(emit).not.toHaveBeenCalledWith(
      events.manualJournals.onEditing,
      expect.anything(),
    );
    expect(await state()).toEqual(saved);

    // A late rejection during the GL rewrite must still roll back the source graph.
    jest
      .spyOn(LedgerStorageService.prototype, 'getReconciledReferenceEntries')
      .mockResolvedValueOnce([]);
    await expectLocked(edit(journal(46)), reconciliationId);
    expect(await state()).toEqual(saved);

    await undoReconciliation(reconciliationId);
    await edit({ ...body, entries: [debit, { ...extra, credit: 100 }] }).expect(
      200,
    );
    expect((await state()).ledger).toHaveLength(2);
  });

  /** Keeps independent locks on split bank rows cleared on different statements. */
  it('releases only the affected line when the later statement is undone', async () => {
    const secondId = await reconcileEntry(
      bankId,
      '2034-03-12',
      -100,
      'Journal',
      journalId,
      3,
    );
    const before = await state();
    const body = journal();
    const [debit, first, second] = body.entries;
    await edit({
      ...body,
      entries: [{ ...debit, accountId: 1020 }, first, second],
    }).expect(200);
    const after = await state();
    expect(after.ledger.slice(1)).toEqual(before.ledger.slice(1));
    expect(after.ledger[0].accountId).toBe(1020);
    expect(after.balance).toBe(-100);

    await expectLocked(edit(journal(46)), secondId);
    await undoReconciliation(secondId);
    await edit(journal(46)).expect(200);
    await expectLocked(remove(journalId), reconciliationId);
    const updated = await state();
    expect(updated.ledger[1]).toEqual(before.ledger[1]);
    expect(updated.balance).toBe(-118);
    expect(updated.links).toEqual(before.links);
  });

  /** Exercises direct deletion and both modes of bulk deletion. */
  it('blocks whole-journal deletion while any entry is reconciled', async () => {
    const saved = await state();
    await expectLocked(remove(journalId), reconciliationId);
    const other = await create();
    const ids = [journalId, other];
    const preview = await post(`${path}/validate-bulk-delete`, { ids }).expect(
      201,
    );
    expect(preview.body).toMatchObject({
      deletable_ids: [other],
      non_deletable_ids: [journalId],
    });
    await expectLocked(
      post(`${path}/bulk-delete`, { ids: [journalId] }),
      reconciliationId,
    );
    await post(`${path}/bulk-delete`, { ids, skipUndeletable: true }).expect(
      201,
    );
    expect(await ManualJournal.query(db).findById(other)).toBeUndefined();
    expect(await state()).toEqual(saved);
    await undoReconciliation(reconciliationId);
    await remove(journalId).expect(200);
    expect((await state()).balance).toBe(0);
  });
});
