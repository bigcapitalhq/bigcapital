import { EventEmitter } from 'node:events';
import subscriptionConfig from '@/common/config/subscription';
import { SYSTEM_DATABASE_SCHEMA } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { DeploymentMode } from '@/utils/deployment';
import { FreeTransactionUsageService } from './FreeTransactionUsage.service';
import { ERRORS } from '../types';

/**
 * Uses the real tenant unit of work with observable system totals and reference writes.
 */
function setup(used = 0, existing: string[] = [], free = true) {
  const connection = { host: 'db', port: 3306, user: 'app' };
  const totals = {
    clone: jest.fn().mockReturnThis(),
    withSchema: jest.fn().mockReturnThis(),
    findById: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    onConflict: jest.fn().mockReturnThis(),
    merge: jest.fn(),
    where: jest.fn().mockReturnThis(),
    forShare: jest.fn().mockReturnThis(),
    forUpdate: jest.fn().mockReturnThis(),
    select: jest.fn().mockResolvedValue({ used }),
    patch: jest.fn(),
  };
  const query = {
    clone: jest.fn().mockReturnThis(),
    withSchema: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    whereIn: jest.fn().mockReturnThis(),
    forUpdate: jest.fn().mockReturnThis(),
    select: jest.fn().mockResolvedValue(
      existing.map(
        /**
         * Returns each previously saved identity for this organization.
         */
        (usageKey) => ({ usageKey, units: 1 }),
      ),
    ),
    insert: jest.fn(),
    delete: jest.fn(),
  };
  let finish: () => void;
  let fail: (error: Error) => void;
  const executionPromise = new Promise<void>(
    /**
     * Mirrors the completion signal on a Knex transaction.
     */
    (resolve, reject) => {
      finish = resolve;
      fail = reject;
    },
  );
  // Knex consumes the transaction rejection even when nobody is awaiting the signal.
  void executionPromise.catch(jest.fn());
  const transaction = Object.assign(new EventEmitter(), {
    client: { config: { connection } },
    executionPromise,
    commit: jest.fn(
      /**
       * A successful commit resolves the tenant transaction.
       */
      async () => {
        transaction.emit('query', { sql: 'COMMIT;' });
        finish();
      },
    ),
    rollback: jest.fn(
      /**
       * A preview's rollback without an error resolves the same promise.
       */
      async (error?: Error) => {
        transaction.emit('query', { sql: 'ROLLBACK' });
        if (error) fail(error);
        else finish();
      },
    ),
  });
  const tenantDB = jest.fn().mockReturnValue({
    transaction: jest.fn().mockResolvedValue(transaction),
  });
  const systemTrx = {
    commit: jest.fn(),
    rollback: jest.fn(),
    executionPromise: Promise.resolve(),
  };
  const system = { ...connection, database: 'Billing_prod' };
  const usageModel = {
    query: jest.fn().mockReturnValue(totals),
    knex: jest
      .fn()
      .mockReturnValue({ client: { config: { connection: system } } }),
    startTransaction: jest.fn().mockResolvedValue(systemTrx),
    transaction: jest.fn(
      /**
       * Run the billing read on the system connection.
       */
      async (work) => work(systemTrx),
    ),
  };
  const recordModel = { query: jest.fn().mockReturnValue(query) };
  const access = {
    requiresTransactionLimit: jest.fn().mockResolvedValue(free),
  };
  const service = new FreeTransactionUsageService(
    { getTenant: jest.fn().mockResolvedValue({ id: 9 }) } as never,
    access as never,
    usageModel as never,
    recordModel as never,
    subscriptionConfig(),
  );
  return {
    service,
    uow: new UnitOfWork(tenantDB),
    totals,
    query,
    transaction,
    usageModel,
    recordModel,
    system,
    systemTrx,
    access,
  };
}

/** Covers the reusable allowance and the relationship between nested documents and feed rows. */
describe('FreeTransactionUsageService', () => {
  /** Runs the counter on Cloud independently of the developer environment. */
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DEPLOYMENT_MODE: DeploymentMode.Cloud,
    });
    delete process.env.SUBSCRIPTION_FREE_TRANSACTIONS_LIMIT;
  });
  afterEach(jest.restoreAllMocks);

  /** An increased allowance makes the next slot available without resetting prior usage. */
  it('reports and enforces a limit above the default', async () => {
    process.env.SUBSCRIPTION_FREE_TRANSACTIONS_LIMIT = '16';
    const { service, transaction, totals } = setup(15);
    await expect(service.getUsage(9)).resolves.toEqual({ used: 15, limit: 16 });
    await service.track(transaction as never, 'Bill', 1);
    expect(totals.patch).toHaveBeenCalledWith({ used: 16 });
  });

  it.each([0, 3])(
    'rejects the next posting at the configured limit of %i',
    /**
     * Billing and the limit error must both reflect the configured allowance.
     */
    async (limit) => {
      process.env.SUBSCRIPTION_FREE_TRANSACTIONS_LIMIT = String(limit);
      const { service, transaction, totals } = setup(limit);
      await expect(service.getUsage(9)).resolves.toEqual({
        used: limit,
        limit,
      });
      await expect(
        service.track(transaction as never, 'Bill', 1),
      ).rejects.toMatchObject({
        response: {
          errors: [
            {
              type: ERRORS.TRANSACTION_LIMIT_REACHED,
              payload: { used: limit, limit, requested: 1 },
            },
          ],
        },
      });
      expect(totals.patch).not.toHaveBeenCalled();
    },
  );

  /** Lowering the cap must not discard recorded usage above the new limit. */
  it('decrements the stored total when deleting above a reduced limit', async () => {
    process.env.SUBSCRIPTION_FREE_TRANSACTIONS_LIMIT = '5';
    const { service, transaction, totals } = setup(12, ['Bill:1']);
    await service.trackDelete(transaction as never, 'Bill', 1);
    expect(totals.patch).toHaveBeenCalledWith({ used: 11 });
  });

  /** A duplicate event or an edit for an existing transaction never spends another slot. */
  it('counts distinct saved documents across a nested operation', async () => {
    const {
      service,
      uow,
      totals,
      query,
      access,
      transaction,
      usageModel,
      recordModel,
    } = setup(13, ['Expense:1']);
    await uow.withTransaction(
      /**
       * Emulates import rows that reuse an outer database transaction.
       */
      async (trx) => {
        service.beginBatch(trx);
        await service.track(trx, 'SaleInvoice', 1);
        await service.track(trx, 'SaleInvoice', '1');
        await service.track(trx, 'Expense', 1);
        await service.trackEdit(trx);
        await uow.withTransaction(
          /**
           * A bill and an invoice may have the same numeric ID.
           */
          (inner) => service.track(inner, 'Bill', 1),
          trx,
        );
        expect(query.insert).not.toHaveBeenCalled();
        await service.finishBatch(trx);
        expect(query.insert).toHaveBeenCalledTimes(2);
        expect(transaction.commit).not.toHaveBeenCalled();
      },
    );
    expect(access.requiresTransactionLimit).toHaveBeenCalledTimes(1);
    expect(usageModel.startTransaction).not.toHaveBeenCalled();
    expect(usageModel.query).toHaveBeenCalledWith(transaction);
    expect(recordModel.query).toHaveBeenCalledWith(transaction);
    expect(totals.withSchema).toHaveBeenCalledWith(SYSTEM_DATABASE_SCHEMA);
    expect(query.withSchema).toHaveBeenCalledWith(SYSTEM_DATABASE_SCHEMA);
    expect(totals.insert).toHaveBeenCalledWith({ tenantId: 9 });
    expect(totals.merge).toHaveBeenCalledWith(['tenantId']);
    expect(totals.findById).toHaveBeenCalledWith(9);
    expect(totals.forUpdate).toHaveBeenCalledTimes(1);
    expect(totals.where).toHaveBeenCalledWith({ tenantId: 9 });
    expect(query.where).toHaveBeenCalledWith({ tenantId: 9 });
    expect(totals.patch).toHaveBeenCalledWith({ used: 15 });
    expect(query.insert.mock.calls).toEqual([
      [{ tenantId: 9, usageKey: 'SaleInvoice:1', units: 1 }],
      [{ tenantId: 9, usageKey: 'Bill:1', units: 1 }],
    ]);
  });

  it.each(['CashflowTransaction', 'BillPayment', 'PaymentReceive'])(
    'counts the feed once and remembers the generated %s for future edits',
    /**
     * Matching and categorization generate documents before the final feed event.
     */
    async (type) => {
      const { service, uow, totals, query } = setup(14, ['BankFeed:3']);
      await uow.withTransaction(
        /**
         * Includes a previously matched row and a duplicate input.
         */
        async (trx) => {
          service.beginBatch(trx);
          await service.track(trx, type, 42);
          await service.trackBankFeeds(trx, [3, 4, 4]);
        },
      );
      expect(totals.patch).toHaveBeenCalledWith({ used: 15 });
      expect(query.insert.mock.calls).toEqual([
        [{ tenantId: 9, usageKey: `${type}:42`, units: 0 }],
        [{ tenantId: 9, usageKey: 'BankFeed:4', units: 1 }],
      ]);
    },
  );

  /** Only stored units are released, even when a delete event is delivered twice. */
  it('removes counted and zero-cost references and skips uncounted documents', async () => {
    const { service, uow, totals, query } = setup(15);
    query.select.mockResolvedValueOnce([
      { usageKey: 'BankFeed:7', units: 1 },
      { usageKey: 'BankFeed:8', units: 1 },
      { usageKey: 'CashflowTransaction:42', units: 0 },
    ]);
    await uow.withTransaction(
      /**
       * One grouped undo deletes a generated cashflow and restores both feeds.
       */
      async (trx) => {
        service.beginBatch(trx);
        await service.trackDelete(trx, 'BankFeed', 7);
        await service.trackDelete(trx, 'BankFeed', '7');
        await service.trackDelete(trx, 'BankFeed', 8);
        await service.trackDelete(trx, 'CashflowTransaction', 42);
        await service.trackDelete(trx, 'SaleInvoice', 7);
        await service.finishBatch(trx);
      },
    );
    expect(totals.insert).not.toHaveBeenCalled();
    expect(totals.forUpdate).toHaveBeenCalledTimes(1);
    expect(query.select).toHaveBeenCalledWith('usageKey', 'units');
    expect(query.where).toHaveBeenLastCalledWith({ tenantId: 9 });
    expect(query.whereIn).toHaveBeenLastCalledWith('usageKey', [
      'BankFeed:7',
      'BankFeed:8',
      'CashflowTransaction:42',
    ]);
    expect(query.delete).toHaveBeenCalledTimes(1);
    expect(totals.patch).toHaveBeenCalledWith({ used: 13 });
  });

  /** A missing reference can be historical, already deleted, or created and removed before commit. */
  it('cannot restore a slot without a recorded charge', async () => {
    const { service, uow, totals, query } = setup(8);
    await uow.withTransaction(
      /**
       * No new reference survives this transaction.
       */
      async (trx) => {
        service.beginBatch(trx);
        await service.trackDelete(trx, 'Expense', 1);
        await service.track(trx, 'Bill', 2);
        await service.trackDelete(trx, 'Bill', 2);
        await service.finishBatch(trx);
      },
    );
    expect(query.delete).not.toHaveBeenCalled();
    expect(query.insert).not.toHaveBeenCalled();
    expect(totals.patch).not.toHaveBeenCalled();
  });

  /** A replacement can use a slot released in the same transaction. */
  it('applies the net change at the limit and preserves a re-matched feed', async () => {
    const { service, uow, totals, query } = setup(15, [
      'BankFeed:7',
      'BankFeed:8',
    ]);
    await uow.withTransaction(
      /**
       * Undo two matches and post one of them again with a new feed row.
       */
      async (trx) => {
        service.beginBatch(trx);
        await service.trackDelete(trx, 'BankFeed', 7);
        await service.trackDelete(trx, 'BankFeed', 8);
        await service.trackBankFeeds(trx, [8, 9]);
      },
    );
    expect(query.whereIn).toHaveBeenLastCalledWith('usageKey', ['BankFeed:7']);
    expect(query.delete).toHaveBeenCalledTimes(1);
    expect(query.insert).toHaveBeenCalledWith({
      tenantId: 9,
      usageKey: 'BankFeed:9',
      units: 1,
    });
    expect(totals.patch).not.toHaveBeenCalled();
  });

  /** Listener failures reach the caller with the original commit method intact. */
  it('rejects a standalone posting during its event without changing the tenant commit', async () => {
    const { service, transaction, totals } = setup(15);
    const commit = transaction.commit;
    await expect(
      service.track(transaction as never, 'Bill', 9),
    ).rejects.toMatchObject({
      response: { errors: [{ type: ERRORS.TRANSACTION_LIMIT_REACHED }] },
    });
    expect(transaction.commit).toBe(commit);
    expect(commit).not.toHaveBeenCalled();
    expect(transaction.listenerCount('query')).toBe(0);
    expect(totals.patch).not.toHaveBeenCalled();
  });

  /** Import previews are discarded even when the entire allowance is consumed. */
  it('bypasses the counter for previewed imports', async () => {
    const { service, transaction, usageModel } = setup(15);
    const trx = transaction as never;
    service.beginBatch(trx);
    await service.track(trx, 'Bill', 9);
    await service.finishBatch(trx, true);
    expect(usageModel.query).not.toHaveBeenCalled();
  });

  /** A usage failure rolls back the accounting deletion with its original charge intact. */
  it('aborts the delete if the system counter cannot be updated', async () => {
    const { service, uow, transaction, totals } = setup(1, ['Bill:2']);
    const error = new Error('Counter write failed');
    totals.patch.mockRejectedValueOnce(error);
    await expect(
      uow.withTransaction(
        /**
         * Attempts to delete the last counted bill.
         */
        (trx) => service.trackDelete(trx, 'Bill', 2),
      ),
    ).rejects.toBe(error);
    expect(totals.patch).toHaveBeenCalledWith({ used: 0 });
    expect(transaction.rollback).toHaveBeenCalledWith(error);
    expect(transaction.commit).not.toHaveBeenCalled();
  });

  /** A batch that would cross the cap rolls back all accounting and usage changes. */
  it('rejects an oversized batch before committing', async () => {
    const { service, uow, transaction, query, totals } = setup(14);
    await expect(
      uow.withTransaction(
        /**
         * Two distinct feed rows require two remaining slots.
         */
        (trx) => service.trackBankFeeds(trx, [7, 8]),
      ),
    ).rejects.toMatchObject({
      response: {
        errors: [
          {
            type: ERRORS.TRANSACTION_LIMIT_REACHED,
            payload: { used: 14, limit: 15, requested: 2 },
          },
        ],
      },
    });
    expect(transaction.rollback).toHaveBeenCalledTimes(1);
    expect(transaction.commit).not.toHaveBeenCalled();
    expect(query.insert).not.toHaveBeenCalled();
    expect(totals.patch).not.toHaveBeenCalled();
  });

  /** A repeated match event for a recorded feed leaves the total intact. */
  it('allows a previously counted reference at the cap', async () => {
    const { service, uow, totals, query } = setup(15, ['BankFeed:7']);
    await uow.withTransaction(
      /**
       * Recategorization generates a different cashflow for the same feed.
       */
      async (trx) => {
        service.beginBatch(trx);
        await service.track(trx, 'CashflowTransaction', 19);
        await service.trackBankFeeds(trx, [7]);
      },
    );
    expect(totals.patch).not.toHaveBeenCalled();
    expect(query.insert).toHaveBeenCalledWith({
      tenantId: 9,
      usageKey: 'CashflowTransaction:19',
      units: 0,
    });
  });

  /** Historical transactions have no reference rows and remain editable without initializing usage. */
  it('starts at zero and leaves the counter untouched on an edit to an older document', async () => {
    const { service, uow, totals, query, transaction, access } = setup();
    totals.select.mockResolvedValue(undefined);
    await expect(service.getUsage(9)).resolves.toEqual({ used: 0, limit: 15 });
    await uow.withTransaction(
      /**
       * Emulates an organization whose first action after rollout is an edit.
       */
      (trx) => service.trackEdit(trx),
    );
    expect(access.requiresTransactionLimit).toHaveBeenCalledWith(9);
    expect(transaction.commit).toHaveBeenCalledTimes(1);
    expect(totals.insert).not.toHaveBeenCalled();
    expect(query.insert).not.toHaveBeenCalled();
    expect(totals.patch).not.toHaveBeenCalled();
  });

  /** Checks access before allowing an edit, even if that edit needs no usage record. */
  it('rejects an edit after the subscription lapses', async () => {
    const { service, uow, transaction, access } = setup();
    const error = new Error('Subscription inactive');
    access.requiresTransactionLimit.mockRejectedValueOnce(error);
    await expect(
      uow.withTransaction(
        /**
         * Represents a background edit that runs without an HTTP guard.
         */
        (trx) => service.trackEdit(trx),
      ),
    ).rejects.toBe(error);
    expect(transaction.rollback).toHaveBeenCalledWith(error);
    expect(transaction.commit).not.toHaveBeenCalled();
  });

  /** Free usage can be requested before onboarding creates the tenant database. */
  it('reports zero for missing totals and caps displayed usage at the limit', async () => {
    const { service, usageModel, totals, recordModel, systemTrx } = setup(18);
    totals.select.mockResolvedValueOnce(undefined);
    await expect(service.getUsage(8)).resolves.toEqual({
      used: 0,
      limit: 15,
    });
    await expect(service.getUsage(9)).resolves.toEqual({
      used: 15,
      limit: 15,
    });
    expect(usageModel.query.mock.calls).toEqual([[systemTrx], [systemTrx]]);
    expect(totals.forShare).toHaveBeenCalledTimes(2);
    expect(totals.findById.mock.calls).toEqual([[8], [9]]);
    expect(recordModel.query).not.toHaveBeenCalled();
  });

  /** Separate credentials must use the system connection even on a common host. */
  it('rolls back a separate system transaction on tenant commit failure', async () => {
    const {
      service,
      uow,
      transaction,
      system,
      systemTrx,
      totals,
      usageModel,
      recordModel,
    } = setup();
    system.user = 'billing';
    const error = new Error('Tenant commit failed');
    transaction.commit.mockRejectedValueOnce(error);
    await expect(
      uow.withTransaction(
        /**
         * Saves a new invoice within the tenant transaction.
         */
        (trx) => service.track(trx, 'SaleInvoice', 5),
      ),
    ).rejects.toBe(error);
    expect(usageModel.query).toHaveBeenCalledWith(systemTrx);
    expect(recordModel.query).toHaveBeenCalledWith(systemTrx);
    expect(totals.withSchema).not.toHaveBeenCalled();
    expect(totals.patch).toHaveBeenCalledWith({ used: 1 });
    expect(systemTrx.rollback).toHaveBeenCalledTimes(1);
    expect(systemTrx.commit).not.toHaveBeenCalled();
  });

  /** A separate transaction follows only a real commit, including previews that resolve successfully. */
  it.each([true, false])(
    'settles the separate transaction when preview is %s',
    /**
     * Both outcomes resolve Knex executionPromise but have different effects on usage.
     */
    async (preview) => {
      const { service, systemTrx, system, transaction, usageModel } = setup(1, [
        'Bill:1',
      ]);
      system.host = 'billing-host';
      const commit = transaction.commit;
      await service.trackDelete(transaction as never, 'Bill', 1);
      await service.trackEdit(transaction as never);
      expect(transaction.commit).toBe(commit);
      expect(usageModel.startTransaction).toHaveBeenCalledTimes(1);
      expect(systemTrx.commit).not.toHaveBeenCalled();
      if (preview) await transaction.rollback();
      else await transaction.commit();
      expect(systemTrx.rollback).toHaveBeenCalledTimes(preview ? 1 : 0);
      expect(systemTrx.commit).toHaveBeenCalledTimes(preview ? 0 : 1);
      expect(transaction.listenerCount('query')).toBe(0);
    },
  );

  /** A rejected system write must precede and prevent a separate tenant commit. */
  it('aborts the tenant write if a separate system database rejects usage', async () => {
    const { service, uow, transaction, system, usageModel } = setup(15);
    system.host = 'billing-host';
    await expect(
      uow.withTransaction(
        /**
         * Attempts a new posting with an exhausted allowance.
         */
        (trx) => service.track(trx, 'Bill', 1),
      ),
    ).rejects.toMatchObject({
      response: { errors: [{ type: ERRORS.TRANSACTION_LIMIT_REACHED }] },
    });
    expect(usageModel.startTransaction).toHaveBeenCalledTimes(1);
    expect(transaction.rollback).toHaveBeenCalledTimes(1);
    expect(transaction.commit).not.toHaveBeenCalled();
  });

  /** Subscription and deployment checks must run before any usage queries. */
  it('skips the counter for subscribers and self-hosted deployments', async () => {
    const { service, uow, usageModel, recordModel, access } = setup(
      15,
      [],
      false,
    );
    await uow.withTransaction(
      /**
       * A paid organization can create another financial transaction.
       */
      async (trx) => {
        await service.track(trx, 'Expense', 20);
        await service.trackDelete(trx, 'Expense', 1);
      },
    );
    expect(usageModel.query).not.toHaveBeenCalled();
    expect(recordModel.query).not.toHaveBeenCalled();
    process.env.DEPLOYMENT_MODE = DeploymentMode.SelfHosted;
    await service.track(undefined, 'Bill', 1);
    await service.trackDelete(undefined, 'Bill', 1);
    await service.trackBankFeeds(undefined, [1]);
    expect(access.requiresTransactionLimit).toHaveBeenCalledTimes(1);
  });
});
