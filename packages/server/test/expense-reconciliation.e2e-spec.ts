import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import request = require('supertest');
import { events } from '@/common/events/events';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { BankReconciliation } from '@/modules/BankingReconciliation/models/BankReconciliation';
import { CommandExpenseValidator } from '@/modules/Expenses/commands/CommandExpenseValidator.service';
import { Expense } from '@/modules/Expenses/models/Expense.model';
import { ExpenseCategory } from '@/modules/Expenses/models/ExpenseCategory.model';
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

/** Exercises expense mutations against a completed bank reconciliation. */
describe('Reconciled expenses (e2e)', () => {
  const paymentDate = '2034-03-10';
  const expenseAccountId = 1021;
  let db: Knex;
  let bankId: number;
  let expenseId: number;
  let reconciliationId: number;

  /**
   * Builds one published expense paid by the isolated bank account.
   */
  const expenseBody = (amount: number) => ({
    paymentDate,
    paymentAccountId: bankId,
    branchId: 1,
    exchangeRate: 1,
    publish: true,
    categories: [{ index: 1, expenseAccountId, amount }],
  });

  /**
   * Reads the persisted account balances independently of the ledger.
   */
  const balances = async () => {
    const bank = await db('accounts').where({ id: bankId }).first('amount');
    const category = await db('accounts')
      .where({ id: expenseAccountId })
      .first('amount');
    return { bank: Number(bank.amount), category: Number(category.amount) };
  };

  /**
   * Reloads the source, its posting and the reconciliation link after a request.
   */
  const state = async (id = expenseId) => ({
    expense: await Expense.query(db).findById(id),
    categories: await ExpenseCategory.query(db).where('expenseId', id),
    entries: await AccountTransaction.query(db)
      .where({ referenceType: 'Expense', referenceId: id })
      .orderBy('index'),
    balances: await balances(),
    reconciliation: await BankReconciliation.query(db)
      .findById(reconciliationId)
      .withGraphFetched('transactions'),
  });

  /**
   * Clears only the original expense's bank credit on the statement.
   */
  const reconcile = async () => {
    reconciliationId = await reconcileEntry(
      bankId,
      paymentDate,
      -72,
      'Expense',
      expenseId,
      1,
    );

    const saved = await state();
    expect(saved).toMatchObject({
      expense: { totalAmount: 72 },
      categories: [{ amount: 72 }],
      entries: [
        { accountId: bankId, credit: 72 },
        { accountId: expenseAccountId, debit: 72 },
      ],
      reconciliation: {
        status: 'reconciled',
        transactions: [{ accountTransactionId: saved.entries[0].id }],
      },
    });
    return saved;
  };

  /** Creates a bank with no prior statement or balance in the signed-in tenant. */
  beforeAll(async () => {
    db = await getTenantDb();
    bankId = await createBankAccount();
  });

  /** Publishes a fresh expense for each scenario. */
  beforeEach(async () => {
    const created = await post('/expenses', expenseBody(72)).expect(201);
    expenseId = created.body.id;
  });

  /** Removes the test statement and reverses any remaining expenses. */
  afterEach(async () => {
    jest.restoreAllMocks();
    if (!bankId) return;
    await BankReconciliation.query(db).where({ accountId: bankId }).delete();
    const remaining = await Expense.query(db).where({
      paymentAccountId: bankId,
    });
    for (const expense of remaining) {
      await request(app.getHttpServer())
        .delete(`/expenses/${expense.id}`)
        .set(authHeaders())
        .expect(200);
    }
  });

  /** Removes the bank once all its test transactions have been reversed. */
  afterAll(async () => {
    if (!bankId) return;
    await request(app.getHttpServer())
      .delete(`/accounts/${bankId}`)
      .set(authHeaders())
      .expect(200);
  });

  it.each(['edit', 'delete'])(
    'rejects an expense %s until the reconciliation is undone',
    /**
     * Retries the identical request and verifies the committed accounting effect.
     */
    async (operation) => {
      const saved = await reconcile();
      const path = `/expenses/${expenseId}`;
      /**
       * Repeats the mutation against the same expense before and after undo.
       */
      const mutate = () =>
        operation === 'edit'
          ? request(app.getHttpServer())
              .put(path)
              .set(authHeaders())
              .send(expenseBody(95))
          : request(app.getHttpServer()).delete(path).set(authHeaders());

      const emit = jest.spyOn(app.get(EventEmitter2), 'emitAsync');
      const beforeChange =
        operation === 'edit'
          ? events.expenses.onEditing
          : events.expenses.onDeleting;
      await expectLocked(mutate(), reconciliationId);
      expect(emit).not.toHaveBeenCalledWith(beforeChange, expect.anything());
      expect(await state()).toEqual(saved);

      // Force the ledger to discover the lock after the source write.
      const preflight = jest
        .spyOn(
          CommandExpenseValidator.prototype,
          'validateExpenseNotReconciled',
        )
        .mockResolvedValueOnce(undefined);
      await expectLocked(mutate(), reconciliationId);
      expect(preflight).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith(beforeChange, expect.anything());
      expect(await state()).toEqual(saved);

      await undoReconciliation(reconciliationId);
      await mutate().expect(200);

      const updated = await state();
      expect(updated.reconciliation.transactions).toEqual([]);
      const amount = operation === 'edit' ? 95 : 0;
      expect(updated.balances.bank).toBeCloseTo(-amount, 2);
      expect(updated.balances.category).toBeCloseTo(
        saved.balances.category - 72 + amount,
        2,
      );
      if (operation === 'edit') {
        expect(updated.expense.totalAmount).toBe(95);
        expect(updated.categories).toMatchObject([{ amount: 95 }]);
        expect(updated.entries).toMatchObject([
          { accountId: bankId, credit: 95 },
          { accountId: expenseAccountId, debit: 95 },
        ]);
      } else {
        expect(updated.expense).toBeUndefined();
        expect(updated.categories).toEqual([]);
        expect(updated.entries).toEqual([]);
      }
    },
  );

  /** Verifies that preview and deletion both distinguish the two bank credits. */
  it('allows a new expense in the same period and skips the reconciled one during bulk deletion', async () => {
    const original = await reconcile();
    const other = await post('/expenses', expenseBody(25)).expect(201);
    const otherId = other.body.id;
    const saved = await state();
    const unlocked = await state(otherId);
    expect(unlocked.entries).toMatchObject([
      { accountId: bankId, credit: 25 },
      { accountId: expenseAccountId, debit: 25 },
    ]);
    const ids = [expenseId, otherId];
    const preview = await post('/expenses/validate-bulk-delete', {
      ids,
    }).expect(201);
    expect(preview.body).toMatchObject({
      deletable_ids: [otherId],
      non_deletable_ids: [expenseId],
      deletable_count: 1,
      non_deletable_count: 1,
    });
    expect(await state()).toEqual(saved);
    expect(await state(otherId)).toEqual(unlocked);
    await expectLocked(
      post('/expenses/bulk-delete', { ids: [expenseId] }),
      reconciliationId,
    );
    expect(await state()).toEqual(saved);
    await post('/expenses/bulk-delete', { ids, skipUndeletable: true }).expect(
      201,
    );
    expect(await state()).toEqual(original);
    const deleted = await state(otherId);
    expect(deleted.expense).toBeUndefined();
    expect(deleted.categories).toEqual([]);
    expect(deleted.entries).toEqual([]);
  });
});
