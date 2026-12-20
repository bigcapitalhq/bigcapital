import request = require('supertest');
import { faker } from '@faker-js/faker';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { BaseQueryBuilder } from '@/models/Model';
import { app, orgainzationId } from './init-app-test';
import { authHeaders, cancelTransactionsLock } from './_utils/gl';

/** Counts how often the injected balance-save failure was hit. */
interface InjectedFailure {
  hits: number;
}

const INVENTORY_ACCOUNT_ID = 1007;
const QUANTITY = 3;
const COST = 7;

/** Runs the callback with the shared organization's tenant database connection. */
const withTenantDb = <T>(callback: (knex: Knex) => Promise<T>): Promise<T> => {
  const cls = app.get(ClsService);
  const tenantKnex = app.get<() => Knex>(TENANCY_DB_CONNECTION);

  return cls.run(
    /** Resolves the tenant connection inside a fresh request context. */
    async () => {
      cls.set('organizationId', orgainzationId);
      await cls.resolveProxyProviders([TENANCY_DB_CONNECTION]);
      return callback(tenantKnex());
    },
  );
};

/** Builds an error shaped like the MariaDB deadlock error. */
const deadlockError = () =>
  Object.assign(
    new Error(
      'Deadlock found when trying to get lock; try restarting transaction',
    ),
    { code: 'ER_LOCK_DEADLOCK', errno: 1213, sqlState: '40001' },
  );

/**
 * Makes saving the stored balance of the given account fail like a MariaDB
 * deadlock, while every other balance change runs normally. The ledger
 * storages are request-scoped (they depend on the request-scoped
 * `AccountRepository`), so `app.get()` only returns a placeholder instance;
 * the failure is injected into the app's own query builder instead.
 */
const failAccountBalanceSaves = (accountId: number): InjectedFailure => {
  const changeAmount = BaseQueryBuilder.prototype.changeAmount;
  const failure: InjectedFailure = { hits: 0 };

  jest.spyOn(BaseQueryBuilder.prototype, 'changeAmount').mockImplementation(
    /** Rejects the balance change of the account and runs every other one. */
    function (
      this: BaseQueryBuilder<any>,
      whereAttributes: { id?: number },
      attribute: string,
      amount: number,
    ) {
      if (
        this.modelClass().tableName === 'accounts' &&
        whereAttributes?.id === accountId
      ) {
        failure.hits += 1;
        throw deadlockError();
      }
      return changeAmount.call(this, whereAttributes, attribute, amount);
    },
  );
  return failure;
};

/** Creates a fresh inventory item that posts to the inventory account 1007. */
const createInventoryItem = async (): Promise<number> => {
  const res = await request(app.getHttpServer())
    .post('/items')
    .set(authHeaders())
    .send({
      name: `GL failure item ${Date.now()}-${faker.string.alphanumeric(6)}`,
      type: 'inventory',
      sellable: true,
      purchasable: true,
      sellAccountId: 1026,
      costAccountId: 1019,
      inventoryAccountId: INVENTORY_ACCOUNT_ID,
      costPrice: COST,
      sellPrice: COST * 2,
    })
    .expect(201);

  return res.body.id;
};

/** Creates a fresh adjustment account that no other transaction touches. */
const createAdjustmentAccount = async (): Promise<number> => {
  const res = await request(app.getHttpServer())
    .post('/accounts')
    .set(authHeaders())
    .send({
      name: `GL failure adjustment ${Date.now()}-${faker.string.alphanumeric(6)}`,
      accountType: 'other-expense',
      code: faker.string.alphanumeric({ length: 6 }).toUpperCase(),
    })
    .expect(201);

  return res.body.id;
};

/** Builds a quick increment adjustment request body. */
const adjustmentBody = (
  itemId: number,
  adjustmentAccountId: number,
  overrides: Record<string, unknown> = {},
) => ({
  date: '2020-01-01',
  type: 'increment',
  adjustmentAccountId,
  reason: 'GL failure e2e',
  description: 'Journal write failure e2e',
  referenceNo: faker.string.alphanumeric(10),
  itemId,
  quantity: QUANTITY,
  cost: COST,
  publish: true,
  warehouseId: 1,
  branchId: 1,
  ...overrides,
});

/** Posts a quick inventory adjustment. */
const postQuickAdjustment = (body: Record<string, unknown>) =>
  request(app.getHttpServer())
    .post('/inventory-adjustments/quick')
    .set(authHeaders())
    .send(body);

/** Creates a fresh item, adjustment account and quick increment adjustment. */
const createAdjustment = async (publish: boolean) => {
  const itemId = await createInventoryItem();
  const accountId = await createAdjustmentAccount();
  const res = await postQuickAdjustment(
    adjustmentBody(itemId, accountId, { publish }),
  ).expect(201);

  return { itemId, accountId, adjustmentId: res.body.id as number };
};

/** Reads the journal lines posted for the adjustment. */
const readJournalLines = (knex: Knex, adjustmentId: number) =>
  knex('accounts_transactions')
    .where({ referenceType: 'InventoryAdjustment', referenceId: adjustmentId })
    .orderBy('id')
    .select('id', 'accountId', 'debit', 'credit');

/** Reads everything the adjustment stores, to compare before and after a request. */
const readAdjustmentState = (
  adjustmentId: number,
  itemId: number,
  accountId: number,
) =>
  withTenantDb(
    /** Collects the adjustment, its entries, movements, journal lines and balance. */
    async (knex) => ({
      adjustment: await knex('inventory_adjustments')
        .where('id', adjustmentId)
        .first(
          'id',
          'type',
          'date',
          'referenceNo',
          'adjustmentAccountId',
          'publishedAt',
        ),
      entries: await knex('inventory_adjustments_entries')
        .where('adjustmentId', adjustmentId)
        .orderBy('index')
        .select('id', 'itemId', 'quantity', 'cost'),
      movements: await knex('inventory_transactions')
        .where('itemId', itemId)
        .orderBy('id')
        .select(
          'id',
          'transactionType',
          'transactionId',
          'direction',
          'quantity',
          'rate',
        ),
      journalLines: await readJournalLines(knex, adjustmentId),
      accountAmount: Number(
        (await knex('accounts').where('id', accountId).first('amount'))
          ?.amount ?? 0,
      ),
    }),
  );

/** Keeps only the journal lines that carry an amount. */
const nonZeroLines = (
  lines: Array<{ accountId: number; debit: number; credit: number }>,
) =>
  lines.filter(
    /** Keeps the line when it carries a debit or credit. */
    (line) => Number(line.debit) !== 0 || Number(line.credit) !== 0,
  );

/** Asserts the adjustment's journal debits inventory and credits the adjustment account. */
const expectAdjustmentJournal = (
  lines: Array<{ accountId: number; debit: number; credit: number }>,
  accountId: number,
  amount: number,
) => {
  const posted = nonZeroLines(lines);
  const inventoryLine = posted.find(
    /** Finds the inventory account line. */
    (line) => line.accountId === INVENTORY_ACCOUNT_ID,
  );
  const adjustmentLine = posted.find(
    /** Finds the adjustment account line. */
    (line) => line.accountId === accountId,
  );

  expect(posted).toHaveLength(2);
  expect(Number(inventoryLine?.debit)).toBeCloseTo(amount, 2);
  expect(Number(adjustmentLine?.credit)).toBeCloseTo(amount, 2);
};

/** Fetches the adjustment through the API. */
const getAdjustment = (adjustmentId: number) =>
  request(app.getHttpServer())
    .get(`/inventory-adjustments/${adjustmentId}`)
    .set(authHeaders());

/** Checks that inventory adjustment requests fail atomically when their journal cannot be saved. */
describe('Inventory adjustment journal failures (e2e)', () => {
  /** Lifts any transactions lock other suites left on the shared organization. */
  beforeAll(async () => {
    await cancelTransactionsLock();
  });

  /** Removes the injected database failure after each test. */
  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** Requests where saving one account balance fails like a deadlock. */
  describe('when writing or reverting the journal fails', () => {
    /** A failed quick create must answer an error and roll everything back. */
    it('quick create fails and leaves nothing behind', async () => {
      const itemId = await createInventoryItem();
      const accountId = await createAdjustmentAccount();
      const attemptedIds: number[] = [];
      const eventEmitter = app.get(EventEmitter2);
      const captureId =
        /** Remembers the id of the adjustment the request inserted. */
        ({ inventoryAdjustmentId }: { inventoryAdjustmentId: number }) => {
          attemptedIds.push(inventoryAdjustmentId);
        };
      eventEmitter.on(events.inventoryAdjustment.onQuickCreated, captureId);

      try {
        const failure = failAccountBalanceSaves(accountId);
        const res = await postQuickAdjustment(
          adjustmentBody(itemId, accountId),
        );

        expect(failure.hits).toBeGreaterThan(0);
        expect(res.status).toBeGreaterThanOrEqual(400);
      } finally {
        eventEmitter.off(events.inventoryAdjustment.onQuickCreated, captureId);
      }
      jest.restoreAllMocks();

      const remains = await withTenantDb(
        /** Reads anything the failed request may have stored. */
        async (knex) => ({
          adjustmentEntries: await knex('inventory_adjustments_entries').where(
            'itemId',
            itemId,
          ),
          movements: await knex('inventory_transactions').where(
            'itemId',
            itemId,
          ),
          adjustmentAccountLines: await knex('accounts_transactions').where(
            'accountId',
            accountId,
          ),
          adjustmentLines: attemptedIds.length
            ? await knex('accounts_transactions')
                .where('referenceType', 'InventoryAdjustment')
                .whereIn('referenceId', attemptedIds)
            : [],
          accountAmount: Number(
            (await knex('accounts').where('id', accountId).first('amount'))
              ?.amount ?? 0,
          ),
        }),
      );
      expect(remains).toEqual({
        adjustmentEntries: [],
        movements: [],
        adjustmentAccountLines: [],
        adjustmentLines: [],
        accountAmount: 0,
      });

      expect(attemptedIds).toHaveLength(1);
      await getAdjustment(attemptedIds[0]).expect(404);
    });

    /** A failed publish must answer an error and keep the draft untouched. */
    it('publishing a draft fails and the adjustment stays a draft', async () => {
      const { itemId, accountId, adjustmentId } = await createAdjustment(false);
      const before = await readAdjustmentState(adjustmentId, itemId, accountId);
      expect(before.adjustment.publishedAt).toBeNull();

      const failure = failAccountBalanceSaves(accountId);
      const res = await request(app.getHttpServer())
        .put(`/inventory-adjustments/${adjustmentId}/publish`)
        .set(authHeaders());

      expect(failure.hits).toBeGreaterThan(0);
      expect(res.status).toBeGreaterThanOrEqual(400);
      jest.restoreAllMocks();

      const after = await readAdjustmentState(adjustmentId, itemId, accountId);
      expect(after).toEqual(before);
      expect(after.adjustment.publishedAt).toBeNull();
      expect(after.journalLines).toEqual([]);
    });

    /** A failed edit must answer an error and keep the adjustment as it was. */
    it('editing a published adjustment fails and the adjustment stays unchanged', async () => {
      const { itemId, accountId, adjustmentId } = await createAdjustment(true);
      const before = await readAdjustmentState(adjustmentId, itemId, accountId);
      expectAdjustmentJournal(before.journalLines, accountId, QUANTITY * COST);

      const failure = failAccountBalanceSaves(accountId);
      const res = await request(app.getHttpServer())
        .put(`/inventory-adjustments/${adjustmentId}`)
        .set(authHeaders())
        .send(adjustmentBody(itemId, accountId, { quantity: 4, cost: 5 }));

      expect(failure.hits).toBeGreaterThan(0);
      expect(res.status).toBeGreaterThanOrEqual(400);
      jest.restoreAllMocks();

      const after = await readAdjustmentState(adjustmentId, itemId, accountId);
      expect(after).toEqual(before);
    });

    /** A failed delete must answer an error and keep the adjustment with its postings. */
    it('deleting a published adjustment fails and the adjustment is kept', async () => {
      const { itemId, accountId, adjustmentId } = await createAdjustment(true);
      const before = await readAdjustmentState(adjustmentId, itemId, accountId);
      expectAdjustmentJournal(before.journalLines, accountId, QUANTITY * COST);
      expect(before.movements).toHaveLength(1);

      const failure = failAccountBalanceSaves(accountId);
      const res = await request(app.getHttpServer())
        .delete(`/inventory-adjustments/${adjustmentId}`)
        .set(authHeaders());

      expect(failure.hits).toBeGreaterThan(0);
      expect(res.status).toBeGreaterThanOrEqual(400);
      jest.restoreAllMocks();

      const after = await readAdjustmentState(adjustmentId, itemId, accountId);
      expect(after).toEqual(before);
      await getAdjustment(adjustmentId).expect(200);
    });
  });

  /** Regression checks that the journal is still written and reverted normally. */
  describe('without failures', () => {
    /** A quick create posts the journal lines, the movement and the balance. */
    it('quick create writes the journal lines and the inventory movement', async () => {
      const { itemId, accountId, adjustmentId } = await createAdjustment(true);
      const state = await readAdjustmentState(adjustmentId, itemId, accountId);

      expectAdjustmentJournal(state.journalLines, accountId, QUANTITY * COST);
      expect(state.movements).toHaveLength(1);
      expect(Math.abs(state.accountAmount)).toBeCloseTo(QUANTITY * COST, 2);
    });

    /** Publishing a draft posts its journal lines. */
    it('publishing a draft writes the journal lines', async () => {
      const { itemId, accountId, adjustmentId } = await createAdjustment(false);
      const draft = await readAdjustmentState(adjustmentId, itemId, accountId);
      expect(draft.journalLines).toEqual([]);

      await request(app.getHttpServer())
        .put(`/inventory-adjustments/${adjustmentId}/publish`)
        .set(authHeaders())
        .expect(200);

      const state = await readAdjustmentState(adjustmentId, itemId, accountId);
      expect(state.adjustment.publishedAt).not.toBeNull();
      expectAdjustmentJournal(state.journalLines, accountId, QUANTITY * COST);
      expect(Math.abs(state.accountAmount)).toBeCloseTo(QUANTITY * COST, 2);
    });

    /** Editing a published adjustment replaces its journal lines with the new amount. */
    it('editing a published adjustment rewrites the journal lines', async () => {
      const { itemId, accountId, adjustmentId } = await createAdjustment(true);

      await request(app.getHttpServer())
        .put(`/inventory-adjustments/${adjustmentId}`)
        .set(authHeaders())
        .send(adjustmentBody(itemId, accountId, { quantity: 4, cost: 5 }))
        .expect(200);

      const state = await readAdjustmentState(adjustmentId, itemId, accountId);
      expectAdjustmentJournal(state.journalLines, accountId, 20);
      expect(Math.abs(state.accountAmount)).toBeCloseTo(20, 2);
    });

    /** Deleting a published adjustment removes its journal lines, movement and balance. */
    it('deleting a published adjustment reverts the journal lines and movements', async () => {
      const { itemId, accountId, adjustmentId } = await createAdjustment(true);

      await request(app.getHttpServer())
        .delete(`/inventory-adjustments/${adjustmentId}`)
        .set(authHeaders())
        .expect(200);

      const state = await readAdjustmentState(adjustmentId, itemId, accountId);
      expect(state.adjustment).toBeUndefined();
      expect(state.journalLines).toEqual([]);
      expect(state.movements).toEqual([]);
      expect(state.accountAmount).toBeCloseTo(0, 2);
      await getAdjustment(adjustmentId).expect(404);
    });
  });
});
