import { AccountNormal } from '@/interfaces/Account';
import { Ledger } from './Ledger';
import { ILedgerEntry } from './types/Ledger.types';
import { LedegrAccountsStorage } from './LedgetAccountStorage.service';
import { LedgerContactsBalanceStorage } from './LedgerContactStorage.service';
import { LedgerEntriesStorageService } from './LedgerEntriesStorage.service';

/** One chained call recorded by the fake query builder. */
interface QueryCall {
  method: string;
  args: any[];
}

/** Answers a fake query once it is awaited, from the calls chained on it. */
type QueryResponder = (calls: QueryCall[]) => unknown;

/** Writes the stored value of one target (account, contact or journal line). */
type WriteTarget = (targetId: number, amount?: number) => Promise<unknown>;

const RECEIVABLE_ACCOUNT_ID = 500;

/**
 * Creates a chainable, awaitable fake query that records the chained calls and
 * asks the responder for the result when it is awaited.
 */
const fakeQuery = (respond: QueryResponder) => {
  const calls: QueryCall[] = [];
  let result: Promise<unknown> | undefined;

  const query = new Proxy(
    {},
    {
      /** Records chained calls and answers the query once it is awaited. */
      get(_target, method: string) {
        if (method === 'then') {
          result ??= Promise.resolve().then(
            /** Asks the responder for the query result. */
            () => respond(calls),
          );
          return result.then.bind(result);
        }
        return (
          /** Records the chained call and keeps the chain going. */
          (...args: any[]) => {
            calls.push({ method, args });
            return query;
          }
        );
      },
    },
  );
  return query;
};

/** Creates a tenant model proxy whose queries are answered by the responder. */
const fakeModel = (respond: QueryResponder) =>
  jest.fn(
    /** Returns the fake model class. */
    () => ({
      query:
        /** Starts a new fake query on the model. */
        () => fakeQuery(respond),
    }),
  );

/** Finds the first recorded call with the given method name. */
const findCall = (calls: QueryCall[], method: string) =>
  calls.find(
    /** Matches the call by its method name. */
    (call) => call.method === method,
  );

/** Finds the record id a fake account/contact query targets. */
const targetIdOf = (calls: QueryCall[]): number | undefined => {
  const changeAmount = findCall(calls, 'changeAmount');
  if (changeAmount) return changeAmount.args[0]?.id;

  return findCall(calls, 'findById')?.args[0];
};

/** Builds a ledger entry carrying the fields the storages read. */
const makeEntry = (overrides: Partial<ILedgerEntry>): ILedgerEntry =>
  ({
    credit: 0,
    debit: 0,
    currencyCode: 'USD',
    exchangeRate: 1,
    accountNormal: AccountNormal.DEBIT,
    transactionType: 'ManualJournal',
    transactionId: 1,
    date: '2020-01-01',
    index: 1,
    accountId: 1,
    ...overrides,
  }) as ILedgerEntry;

/** Builds the ids 1..count. */
const range = (count: number) =>
  Array.from(
    { length: count },
    /** Maps the position to a one-based id. */
    (_value, index) => index + 1,
  );

/** Lets queued promise callbacks and `setImmediate` callbacks run. */
const flush = async (rounds = 10) => {
  for (let round = 0; round < rounds; round += 1) {
    await new Promise(
      /** Resolves on the next turn of the event loop. */
      (resolve) => setImmediate(resolve),
    );
  }
};

/** Runs one storage method against fake models and reports which targets it started. */
interface StorageHarness {
  /** Name of the storage method under test. */
  name: string;
  /** Builds a ledger that affects the given number of targets with ids 1..count. */
  ledger: (count: number) => Ledger;
  /** Runs the storage method, writing each target through `write`. */
  save: (
    ledger: Ledger,
    write: WriteTarget,
    onStart: (targetId: number) => void,
  ) => Promise<void>;
}

/** Ignores the start of a record's save. */
function ignoreStart(): void {}

/** Fake tenancy context with a USD base currency. */
const tenancyContext = () => ({
  getTenant: jest.fn().mockResolvedValue({ metadata: { baseCurrency: 'USD' } }),
});

/** Runs `saveAccountsBalance` with fake models; accounts are the targets. */
const saveAccountsBalance = (
  ledger: Ledger,
  write: WriteTarget,
  onStart: (targetId: number) => void = ignoreStart,
  dependants: Record<number, number[]> = {},
) => {
  const accountRepository = {
    getDependencyGraph: jest.fn().mockResolvedValue({
      dependantsOf:
        /** Returns the dependant (parent) accounts of the given account. */
        (accountId: number) => dependants[accountId] ?? [],
    }),
  };
  const accountModel = fakeModel(
    /** Answers the account queries and routes the balance change to `write`. */
    (calls) => {
      const accountId = targetIdOf(calls);
      onStart(accountId);

      const changeAmount = findCall(calls, 'changeAmount');
      if (changeAmount) return write(accountId, changeAmount.args[2]);
      if (findCall(calls, 'patch')) return 0;

      return { id: accountId, currencyCode: 'USD' };
    },
  );
  const storage = new LedegrAccountsStorage(
    tenancyContext() as any,
    accountRepository as any,
    accountModel as any,
  );
  return storage.saveAccountsBalance(ledger);
};

/** Runs `saveContactsBalance` with fake models; contacts are the targets. */
const saveContactsBalance = (
  ledger: Ledger,
  write: WriteTarget,
  onStart: (targetId: number) => void = ignoreStart,
) => {
  const contactModel = fakeModel(
    /** Answers the contact queries and routes the balance change to `write`. */
    (calls) => {
      const contactId = targetIdOf(calls);
      onStart(contactId);

      const changeAmount = findCall(calls, 'changeAmount');
      if (changeAmount) return write(contactId, changeAmount.args[2]);

      return { id: contactId, currencyCode: 'USD' };
    },
  );
  const accountModel = fakeModel(
    /** Returns the receivable account as the only AR/AP account. */
    () => [{ id: RECEIVABLE_ACCOUNT_ID }],
  );
  const storage = new LedgerContactsBalanceStorage(
    tenancyContext() as any,
    contactModel as any,
    accountModel as any,
  );
  return storage.saveContactsBalance(ledger);
};

/** Runs `saveEntries` with fake models; journal lines (by index) are the targets. */
const saveEntries = (
  ledger: Ledger,
  write: WriteTarget,
  onStart: (targetId: number) => void = ignoreStart,
) => {
  const accountTransactionModel = fakeModel(
    /** Routes each inserted journal line to `write`, keyed by its index. */
    (calls) => {
      const insert = findCall(calls, 'insertAndFetch');
      const index = insert?.args[0]?.index;
      onStart(index);

      return write(index, insert?.args[0]?.debit).then(
        /** Returns the inserted row. */
        () => ({ id: index }),
      );
    },
  );
  const trackingCategoryModel = fakeModel(
    /** Accepts any tracking category insert. */
    () => [],
  );
  const storage = new LedgerEntriesStorageService(
    accountTransactionModel as any,
    trackingCategoryModel as any,
  );
  return storage.saveEntries(ledger);
};

const harnesses: StorageHarness[] = [
  {
    name: 'saveAccountsBalance',
    ledger:
      /** One debit line per account 1..count. */
      (count) =>
        new Ledger(
          range(count).map(
            /** Builds the line of one account. */
            (accountId) =>
              makeEntry({ accountId, debit: 10, index: accountId }),
          ),
        ),
    save:
      /** Saves the accounts balance. */
      (ledger, write, onStart) => saveAccountsBalance(ledger, write, onStart),
  },
  {
    name: 'saveContactsBalance',
    ledger:
      /** One receivable line per contact 1..count. */
      (count) =>
        new Ledger(
          range(count).map(
            /** Builds the receivable line of one contact. */
            (contactId) =>
              makeEntry({
                accountId: RECEIVABLE_ACCOUNT_ID,
                contactId,
                debit: 10,
                index: contactId,
              }),
          ),
        ),
    save:
      /** Saves the contacts balance. */
      (ledger, write, onStart) => saveContactsBalance(ledger, write, onStart),
  },
  {
    name: 'saveEntries',
    ledger:
      /** Journal lines with indexes 1..count. */
      (count) =>
        new Ledger(
          range(count).map(
            /** Builds one non-blank journal line. */
            (index) => makeEntry({ accountId: 1, debit: 10, index }),
          ),
        ),
    save:
      /** Saves the journal lines. */
      (ledger, write, onStart) => saveEntries(ledger, write, onStart),
  },
];

describe.each(harnesses)(
  '$name when saving one record fails',
  /** Runs the failure behaviour checks against one storage method. */
  ({ ledger, save }) => {
    it.each([1, 2, 3])(
      'rejects with the underlying error when record %i of 3 fails right away',
      /** One failing record must make the whole save reject with its error. */
      async (failingId) => {
        const error = new Error(`Deadlock while saving record ${failingId}`);
        const write: WriteTarget =
          /** Fails the chosen record and saves the others. */
          (targetId) =>
            targetId === failingId ? Promise.reject(error) : Promise.resolve(1);

        await expect(save(ledger(3), write, ignoreStart)).rejects.toBe(error);
      },
    );

    /** A failure that settles last must still reject the save with its error. */
    it('rejects with the underlying error when the failure comes after the other saves finished', async () => {
      const error = new Error('Deadlock found when trying to get lock');
      const write: WriteTarget =
        /** Fails record 1 only after every other save has resolved. */
        async (targetId) => {
          if (targetId !== 1) return 1;
          await flush(3);
          throw error;
        };

      await expect(save(ledger(3), write, ignoreStart)).rejects.toBe(error);
    });

    /** After one save fails no further record save may start; running ones may finish. */
    it('does not start saving more records once one save failed', async () => {
      const total = 25;
      const error = new Error('Deadlock found when trying to get lock');
      const started: number[] = [];
      const held = new Map<
        number,
        { resolve: (value: number) => void; reject: (reason: Error) => void }
      >();
      const write: WriteTarget =
        /** Holds every write until the test releases or fails it. */
        (targetId) =>
          new Promise(
            /** Keeps the handles to settle this write later. */
            (resolve, reject) => held.set(targetId, { resolve, reject }),
          );
      const onStart =
        /** Records the first time a record's save touches storage. */
        (targetId: number) => {
          if (!started.includes(targetId)) started.push(targetId);
        };

      const outcome = save(ledger(total), write, onStart).then(
        /** Marks a successful save. */
        () => 'resolved' as const,
        /** Keeps the rejection reason. */
        (reason) => reason,
      );
      await flush();
      expect(held.size).toBeGreaterThan(0);

      // Fail the first record whose save started while the others are held.
      const [firstStarted] = started;
      held.get(firstStarted).reject(error);
      held.delete(firstStarted);
      const startedBeforeFailure = started.length;
      await flush();

      // Let the saves that were already running finish.
      for (let round = 0; round < total && held.size > 0; round += 1) {
        const running = [...held.values()];
        held.clear();
        running.forEach(
          /** Completes one running save. */
          ({ resolve }) => resolve(1),
        );
        await flush();
      }

      expect(started.slice(startedBeforeFailure)).toEqual([]);
      await expect(outcome).resolves.toBe(error);
    });
  },
);

/** Regression checks for saving accounts balances when nothing fails. */
describe('saveAccountsBalance without failures', () => {
  /** Every affected account and its parent accounts get their balance saved. */
  it('saves the balance of every affected account and its dependant accounts', async () => {
    const saved = new Map<number, number>();
    const write: WriteTarget =
      /** Records the balance change of the account. */
      async (accountId, amount) => {
        saved.set(accountId, amount);
        return 1;
      };
    const ledger = new Ledger([
      makeEntry({ accountId: 1, debit: 30, index: 1 }),
      makeEntry({
        accountId: 2,
        credit: 30,
        accountNormal: AccountNormal.CREDIT,
        index: 2,
      }),
    ]);

    await expect(
      saveAccountsBalance(ledger, write, undefined, { 1: [100] }),
    ).resolves.toBeUndefined();

    expect(new Set(saved.keys())).toEqual(new Set([1, 2, 100]));
    expect(saved.get(1)).toBe(30);
    expect(saved.get(2)).toBe(30);
  });

  /** An empty ledger resolves without saving anything. */
  it('saves nothing for an empty ledger', async () => {
    const write = jest.fn<Promise<unknown>, [number, number?]>();

    await expect(
      saveAccountsBalance(new Ledger([]), write),
    ).resolves.toBeUndefined();
    expect(write).not.toHaveBeenCalled();
  });
});

/** Regression checks for saving contacts balances when nothing fails. */
describe('saveContactsBalance without failures', () => {
  /** Every contact with receivable lines gets its balance saved. */
  it('saves the receivable balance of every affected contact', async () => {
    const saved = new Map<number, number>();
    const write: WriteTarget =
      /** Records the balance change of the contact. */
      async (contactId, amount) => {
        saved.set(contactId, amount);
        return 1;
      };
    const ledger = new Ledger([
      makeEntry({
        accountId: RECEIVABLE_ACCOUNT_ID,
        contactId: 7,
        debit: 40,
        index: 1,
      }),
      makeEntry({
        accountId: RECEIVABLE_ACCOUNT_ID,
        contactId: 8,
        credit: 15,
        index: 2,
      }),
      makeEntry({ accountId: 1, credit: 25, index: 3 }),
    ]);

    await expect(saveContactsBalance(ledger, write)).resolves.toBeUndefined();

    expect(new Set(saved.keys())).toEqual(new Set([7, 8]));
    expect(saved.get(7)).toBe(40);
    expect(saved.get(8)).toBe(-15);
  });

  /** An empty ledger resolves without saving anything. */
  it('saves nothing for an empty ledger', async () => {
    const write = jest.fn<Promise<unknown>, [number, number?]>();

    await expect(
      saveContactsBalance(new Ledger([]), write),
    ).resolves.toBeUndefined();
    expect(write).not.toHaveBeenCalled();
  });
});

/** Regression checks for saving journal lines when nothing fails. */
describe('saveEntries without failures', () => {
  /** Only journal lines that carry an amount are inserted. */
  it('saves every non-blank journal line and skips blank ones', async () => {
    const saved = new Map<number, number>();
    const write: WriteTarget =
      /** Records the debit of the inserted journal line. */
      async (index, debit) => {
        saved.set(index, debit);
        return 1;
      };
    const ledger = new Ledger([
      makeEntry({ accountId: 1, debit: 12, index: 1 }),
      makeEntry({ accountId: 2, index: 2 }),
      makeEntry({ accountId: 3, debit: 34, index: 3 }),
    ]);

    await expect(saveEntries(ledger, write)).resolves.toBeUndefined();

    expect(new Set(saved.keys())).toEqual(new Set([1, 3]));
    expect(saved.get(1)).toBe(12);
    expect(saved.get(3)).toBe(34);
  });

  /** An empty ledger resolves without saving anything. */
  it('saves nothing for an empty ledger', async () => {
    const write = jest.fn<Promise<unknown>, [number, number?]>();

    await expect(saveEntries(new Ledger([]), write)).resolves.toBeUndefined();
    expect(write).not.toHaveBeenCalled();
  });
});
