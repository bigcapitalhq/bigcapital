import { UniqueViolationError } from 'objection';
import type { Transaction as PlaidTransaction } from 'plaid';
import { events } from '@/common/events/events';
import { CreateUncategorizedTransactionService } from '@/modules/BankingCategorize/commands/CreateUncategorizedTransaction.service';
import { PlaidSyncDb } from './PlaidSyncDB';

const PLAID_ACCOUNT_ID = 'plaid-checking';
const ACCOUNT_ID = 1000;

/** Build one Plaid delivery with overrideable bank values. */
const plaidTransaction = (
  transactionId: string,
  overrides: Partial<PlaidTransaction> = {},
) =>
  ({
    transaction_id: transactionId,
    account_id: PLAID_ACCOUNT_ID,
    date: '2026-11-02',
    amount: 100,
    name: `Transaction ${transactionId}`,
    iso_currency_code: 'USD',
    pending: false,
    pending_transaction_id: null,
    payment_meta: { payee: null, reference_number: null },
    ...overrides,
  }) as PlaidTransaction;

/** Mirror the padded string comparison of the feed's utf8mb4_bin index. */
function equalColumn(column: string, left: unknown, right: unknown): boolean {
  if (
    column === 'plaidTransactionId' &&
    typeof left === 'string' &&
    typeof right === 'string'
  ) {
    return left.trimEnd() === right.trimEnd();
  }
  return left === right;
}

/**
 * In-memory stand-in for an objection query builder over one table, enough
 * for the queries the Plaid sync runs.
 */
const createQuery = (table: any[], uniqueColumn?: string) => {
  const filters: Array<(row: any) => boolean> = [];
  let first = false;
  let throwIfNotFound = false;
  const matching = () => table.filter((row) => filters.every((f) => f(row)));

  const builder: any = {
    findOne: (where: Record<string, any>) => {
      filters.push((row) =>
        Object.entries(where).every(([key, value]) =>
          equalColumn(key, row[key], value),
        ),
      );
      first = true;
      return builder;
    },
    findById: (id: number) => {
      filters.push((row) => row.id === id);
      first = true;
      return builder;
    },
    whereIn: (column: string, values: any[]) => {
      filters.push((row) =>
        values.some((value) => equalColumn(column, row[column], value)),
      );
      return builder;
    },
    withGraphFetched: () => builder,
    /** Return the fixture rows already in ID order. */
    orderBy: () => builder,
    /** Support row locks for feed and conflict lookups. */
    forUpdate: () => builder,
    /** Supply match links directly from the fixture. */
    modifyGraph: () => builder,
    throwIfNotFound: () => {
      throwIfNotFound = true;
      return builder;
    },
    patch: async (data: any) => {
      const rows = matching();
      rows.forEach((row) => Object.assign(row, data));
      return rows.length;
    },
    increment: async (column: string, amount: number) => {
      matching().forEach((row) => {
        row[column] += amount;
      });
      return 1;
    },
    insertAndFetch: async (data: any) => {
      // Behaves like MySQL with a unique index on `uniqueColumn`.
      if (
        uniqueColumn &&
        data[uniqueColumn] &&
        table.some((row) =>
          equalColumn(uniqueColumn, row[uniqueColumn], data[uniqueColumn]),
        )
      ) {
        throw new UniqueViolationError({
          nativeError: Object.assign(new Error('Duplicate entry'), {
            code: 'ER_DUP_ENTRY',
            errno: 1062,
          }),
          client: 'mysql',
          table: 'uncategorized_cashflow_transactions',
          columns: [uniqueColumn],
          constraint: 'uncategorized_cashflow_trans_plaid_trans_id_unique',
        } as any);
      }
      const row = {
        categorized: false,
        categorizeRefId: null,
        excludedAt: null,
        matchedBankTransactions: [],
        ...data,
        id: table.length + 1,
      };
      table.push(row);
      return { ...row };
    },
    then: (resolve: any, reject: any) => {
      const rows = matching().map((row) => ({ ...row }));
      const result = first ? rows[0] : rows;

      if (throwIfNotFound && !result) {
        return Promise.reject(new Error('NotFoundError')).then(resolve, reject);
      }
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return builder;
};

/** Simulate Plaid sync against tenant-local feed and account records. */
const createSync = (options: { uniquePlaidTransactionId?: boolean } = {}) => {
  const transactions: any[] = [];
  const accounts = [
    {
      id: ACCOUNT_ID,
      plaidAccountId: PLAID_ACCOUNT_ID,
      uncategorizedTransactions: 0,
    },
  ];
  const uniqueColumn = options.uniquePlaidTransactionId
    ? 'plaidTransactionId'
    : undefined;
  const uncategorizedModel = () => ({
    query: () => createQuery(transactions, uniqueColumn),
  });
  const accountModel = () => ({ query: () => createQuery(accounts) });
  const eventPublisher = {
    emitAsync: jest.fn((..._args: any[]) => Promise.resolve([])),
  };
  const uow = { withTransaction: (work: any, trx?: any) => work(trx) };

  const createService = new CreateUncategorizedTransactionService(
    uow as any,
    eventPublisher as any,
    uncategorizedModel as any,
  );
  /** Model the removal of a pending transaction from the feed. */
  const removePendingTransaction = jest.fn(async (id: number) => {
    const index = transactions.findIndex(
      /** Identify the pending feed record by its original ID. */
      (row) => row.id === id,
    );
    transactions.splice(index, 1);
  });
  /** Model exclusion of a posted transaction without deleting it. */
  const excludeBankTransaction = jest.fn(async (id: number) => {
    const row = transactions.find(
      /** Find the open transaction being excluded. */
      (transaction) => transaction.id === id,
    );
    row.excludedAt = new Date();
  });
  const syncDb = new PlaidSyncDb(
    {} as any,
    createService,
    { removePendingTransaction } as any,
    { excludeBankTransaction } as any,
    eventPublisher as any,
    accountModel as any,
    (() => ({})) as any,
    uncategorizedModel as any,
  );
  const createdEvents = () =>
    eventPublisher.emitAsync.mock.calls.filter(
      ([eventName]) =>
        eventName === events.cashflow.onTransactionUncategorizedCreated,
    ).length;

  return {
    syncDb,
    transactions,
    accounts,
    createdEvents,
    createService,
    removePendingTransaction,
    excludeBankTransaction,
    eventPublisher,
  };
};

describe('PlaidSyncDb', () => {
  describe('syncAccountsTransactions', () => {
    it('stores a Plaid transaction delivered twice once', async () => {
      const { syncDb, transactions, createdEvents, eventPublisher } =
        createSync();
      const delivered = [plaidTransaction('tx-1'), plaidTransaction('tx-2')];

      await syncDb.syncAccountsTransactions(delivered);
      const eventsAfterFirstSync = eventPublisher.emitAsync.mock.calls.length;
      await syncDb.syncAccountsTransactions(delivered);

      expect(eventPublisher.emitAsync).toHaveBeenCalledTimes(
        eventsAfterFirstSync,
      );
      expect(transactions.map((t) => t.plaidTransactionId)).toEqual([
        'tx-1',
        'tx-2',
      ]);
      expect(createdEvents()).toBe(2);
    });

    it('stores a transaction listed as added and modified in one update once', async () => {
      const { syncDb, transactions } = createSync();

      await syncDb.syncAccountsTransactions([
        plaidTransaction('tx-1', { amount: 100 }),
        plaidTransaction('tx-1', { amount: 120 }),
      ]);

      expect(transactions).toHaveLength(1);
      expect(transactions[0].amount).toBe(-120);
    });

    it('updates the stored transaction when Plaid modifies it', async () => {
      const { syncDb, transactions } = createSync();

      const original = plaidTransaction('tx-1', { name: 'Coffee pending' });
      await syncDb.syncAccountsTransactions([original]);
      await syncDb.syncAccountsTransactions([
        plaidTransaction('tx-1', {
          amount: 112.5,
          date: '2026-11-03',
          name: 'Coffee shop',
          payment_meta: { ...original.payment_meta, payee: 'Coffee Inc' },
        }),
      ]);

      expect(transactions).toHaveLength(1);
      expect(transactions[0]).toMatchObject({
        id: 1,
        accountId: ACCOUNT_ID,
        amount: -112.5,
        date: '2026-11-03',
        description: 'Coffee shop',
        payee: 'Coffee Inc',
      });
    });

    /** Verifies that only the new transaction emits a creation event. */
    it('updates stored transactions and creates new ones in the same sync', async () => {
      const { syncDb, transactions, createdEvents } = createSync();
      await syncDb.syncAccountsTransactions([plaidTransaction('tx-1')]);

      await syncDb.syncAccountsTransactions([
        plaidTransaction('tx-2', { amount: 50 }),
        plaidTransaction('tx-1', { amount: 120 }),
      ]);

      expect(transactions).toMatchObject([
        { id: 1, plaidTransactionId: 'tx-1', amount: -120 },
        { plaidTransactionId: 'tx-2', amount: -50 },
      ]);
      expect(createdEvents()).toBe(2);
    });

    /** Preserve posting and match links while recording a bank correction. */
    it('stages categorized changes and leaves matched and excluded transactions untouched', async () => {
      const { syncDb, transactions } = createSync();

      await syncDb.syncAccountsTransactions([
        plaidTransaction('tx-categorized'),
        plaidTransaction('tx-matched'),
        plaidTransaction('tx-excluded'),
      ]);
      Object.assign(transactions[0], {
        categorized: true,
        categorizeRefId: 7,
      });
      Object.assign(transactions[1], { matchedBankTransactions: [{ id: 3 }] });
      Object.assign(transactions[2], { excludedAt: new Date() });
      const before = transactions.map((t) => ({ ...t }));

      await syncDb.syncAccountsTransactions([
        plaidTransaction('tx-categorized', { amount: 1 }),
        plaidTransaction('tx-matched', { amount: 2 }),
        plaidTransaction('tx-excluded', { amount: 3 }),
      ]);

      expect(transactions[0]).toMatchObject({
        ...before[0],
        pendingBankUpdate: {
          version: expect.any(String),
          date: '2026-11-02',
          amount: -1,
          currencyCode: 'USD',
          removed: false,
        },
        bankUpdatedAt: expect.any(Date),
        bankUpdateResolvedAt: null,
      });
      expect(transactions.slice(1)).toEqual(before.slice(1));
    });

    /** Only financial changes should generate new versions for review. */
    it('keeps acknowledgements on replay, reopens a new change and clears a reversion', async () => {
      const { syncDb, transactions, createdEvents } = createSync();
      const original = plaidTransaction('posted');
      await syncDb.syncAccountsTransactions([original]);
      const row = transactions[0];
      Object.assign(row, { categorized: true, categorizeRefId: 42 });
      const metadata = {
        name: 'Updated',
        payment_meta: {
          ...original.payment_meta,
          payee: 'Cafe',
          reference_number: 'receipt',
        },
      };
      await syncDb.syncAccountsTransactions([{ ...original, ...metadata }]);
      expect(row).toMatchObject({
        description: 'Updated',
        payee: 'Cafe',
        referenceNo: 'receipt',
      });
      expect(row.pendingBankUpdate).toBeFalsy();

      await syncDb.syncAccountsTransactions([
        { ...original, merchant_name: 'Updated merchant' },
      ]);
      expect(row.payee).toBe('Updated merchant');
      expect(row.pendingBankUpdate).toBeFalsy();

      const changed = { ...original, date: '2026-11-04' };
      await syncDb.syncAccountsTransactions([changed]);
      expect(row.date).toBe(original.date);
      expect(row.pendingBankUpdate.date).toBe(changed.date);
      const first = row.pendingBankUpdate;
      const receivedAt = row.bankUpdatedAt;
      const acknowledged = new Date();
      row.bankUpdateResolvedAt = acknowledged;
      await syncDb.syncAccountsTransactions([{ ...changed, name: 'New memo' }]);
      expect(row.pendingBankUpdate).toEqual(first);
      expect(row.bankUpdatedAt).toEqual(receivedAt);
      expect(row.bankUpdateResolvedAt).toEqual(acknowledged);
      expect(row.description).toBe('New memo');

      await syncDb.syncAccountsTransactions([
        { ...changed, iso_currency_code: 'CAD' },
      ]);
      expect(row.currencyCode).toBe('USD');
      expect(row.pendingBankUpdate.currencyCode).toBe('CAD');
      expect(row.pendingBankUpdate.version).not.toBe(first.version);
      expect(row.bankUpdateResolvedAt).toBeNull();
      await syncDb.syncAccountsTransactions([original]);
      expect(row.pendingBankUpdate).toBeNull();
      expect(row.bankUpdatedAt).toBeNull();
      expect(row.bankUpdateResolvedAt).toBeNull();
      expect(createdEvents()).toBe(1);
    });

    /** Cover removals before and after posting, including repeated deliveries. */
    it('removes pending rows, excludes open rows and stages categorized removals once', async () => {
      const {
        syncDb,
        transactions,
        removePendingTransaction,
        excludeBankTransaction,
      } = createSync();
      const ids = ['booked', 'open', 'pending', 'matched', 'excluded'];
      await syncDb.syncAccountsTransactions([
        plaidTransaction('booked'),
        plaidTransaction('open'),
        plaidTransaction('pending', { pending: true }),
        plaidTransaction('matched'),
        plaidTransaction('excluded'),
      ]);
      const [booked, open, pending, matched, excluded] = transactions;
      booked.categorized = true;
      matched.matchedBankTransactions = [{ id: 1 }];
      excluded.excludedAt = new Date();
      const trx = {} as any;
      await syncDb.syncRemoveTransactions([...ids, 'open', 'pending'], trx);
      const revision = booked.pendingBankUpdate;
      expect(revision).toMatchObject({
        removed: true,
        amount: -100,
        date: '2026-11-02',
        currencyCode: 'USD',
      });
      const resolvedAt = new Date();
      booked.bankUpdateResolvedAt = resolvedAt;
      await syncDb.syncRemoveTransactions(ids, trx);
      expect(removePendingTransaction).toHaveBeenCalledTimes(1);
      expect(removePendingTransaction).toHaveBeenCalledWith(pending.id, trx);
      expect(excludeBankTransaction).toHaveBeenCalledTimes(1);
      expect(excludeBankTransaction).toHaveBeenCalledWith(open.id, trx);
      expect(booked.pendingBankUpdate).toEqual(revision);
      expect(booked.bankUpdateResolvedAt).toEqual(resolvedAt);
      expect(matched.pendingBankUpdate).toBeFalsy();
      expect(excluded.pendingBankUpdate).toBeFalsy();
      await syncDb.syncAccountsTransactions([plaidTransaction('booked')]);
      expect(booked.pendingBankUpdate).toBeNull();
    });

    /** Keep existing duplicate groups and similarly spelled bank IDs separate. */
    it('preserves ambiguous legacy rows and treats Plaid IDs as case sensitive', async () => {
      const { syncDb, transactions } = createSync();
      await syncDb.syncAccountsTransactions([plaidTransaction('Bank')]);
      transactions.push({ ...transactions[0], id: 2, categorized: true });
      await syncDb.syncAccountsTransactions([
        plaidTransaction('Bank', { amount: 120 }),
        plaidTransaction('bank', { amount: 45 }),
      ]);
      await syncDb.syncRemoveTransactions(['Bank']);
      expect(transactions).toMatchObject([
        { amount: -100, excludedAt: null },
        { amount: -100, categorized: true },
        { amount: -45, plaidTransactionId: 'bank', excludedAt: null },
      ]);
      expect(transactions[1].pendingBankUpdate).toBeFalsy();
    });

    /** A padded lookup can find a row whose Plaid ID differs from the requested ID. */
    it('does not remove or reuse a different Plaid ID returned by the database', async () => {
      const { syncDb, excludeBankTransaction, createdEvents } = createSync({
        uniquePlaidTransactionId: true,
      });
      await syncDb.syncAccountsTransactions([plaidTransaction('tx-1 ')]);

      await syncDb.syncRemoveTransactions(['tx-1']);
      expect(excludeBankTransaction).not.toHaveBeenCalled();
      await expect(
        syncDb.syncAccountsTransactions([plaidTransaction('tx-1')]),
      ).rejects.toBeInstanceOf(UniqueViolationError);
      expect(createdEvents()).toBe(1);
    });

    /** Avoid resolving an identity conflict to a different bank account's feed. */
    it('rejects a conflict belonging to another account', async () => {
      const { syncDb, createService, createdEvents } = createSync({
        uniquePlaidTransactionId: true,
      });
      await syncDb.syncAccountsTransactions([
        plaidTransaction('other-account'),
      ]);
      await expect(
        createService.create({
          plaidTransactionId: 'other-account',
          accountId: ACCOUNT_ID + 1,
          date: '2026-11-02',
          currencyCode: 'USD',
          amount: -100,
        }),
      ).rejects.toBeInstanceOf(UniqueViolationError);
      expect(createdEvents()).toBe(1);
    });

    it('counts a pending transaction once it is posted', async () => {
      const { syncDb, transactions, accounts } = createSync();

      await syncDb.syncAccountsTransactions([
        plaidTransaction('tx-1', { pending: true }),
      ]);
      await syncDb.syncAccountsTransactions([
        plaidTransaction('tx-1', { pending: false }),
      ]);

      expect(transactions).toHaveLength(1);
      expect(transactions[0].pending).toBe(false);
      expect(accounts[0].uncategorizedTransactions).toBe(1);
    });

    it('stores each transaction once when two syncs race (unique index)', async () => {
      const { syncDb, transactions, createdEvents } = createSync({
        uniquePlaidTransactionId: true,
      });
      const delivered = [plaidTransaction('tx-1'), plaidTransaction('tx-2')];

      await Promise.all([
        syncDb.syncAccountsTransactions(delivered),
        syncDb.syncAccountsTransactions(delivered),
      ]);

      expect(transactions.map((t) => t.plaidTransactionId)).toEqual([
        'tx-1',
        'tx-2',
      ]);
      // A transaction the other run stored first is not announced again,
      // which would count it twice on the account.
      expect(createdEvents()).toBe(2);
    });
  });
});
