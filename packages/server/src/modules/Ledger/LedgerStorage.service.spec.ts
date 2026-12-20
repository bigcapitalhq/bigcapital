import { EventEmitter2 } from '@nestjs/event-emitter';
import { Account } from '../Accounts/models/Account.model';
import type { AccountRepository } from '../Accounts/repositories/Account.repository';
import type { LedgerClickHouseSink } from '../Analytics/services/LedgerClickHouseSink.service';
import type { TenancyContext } from '../Tenancy/TenancyContext.service';
import { Ledger } from './Ledger';
import { LedgerContactsBalanceStorage } from './LedgerContactStorage.service';
import { LedgerEntriesStorageService } from './LedgerEntriesStorage.service';
import { LedgerStorageService } from './LedgerStorage.service';
import { LedegrAccountsStorage } from './LedgetAccountStorage.service';

/** Exercises the real ledger writers with failures injected at the database boundary. */
describe('Ledger write failures', () => {
  const entry = {
    transactionType: 'Journal',
    transactionId: 1,
    date: '2026-01-01',
    currencyCode: 'USD',
    exchangeRate: 1,
    accountNormal: 'debit',
  };
  const ledger = new Ledger([
    { ...entry, index: 1, accountId: 10, contactId: 5, credit: 0, debit: 5 },
    { ...entry, index: 2, accountId: 2, contactId: 6, credit: 5, debit: 0 },
  ]);

  /** Supplies two accounts and contacts so a failed write has a successor to stop. */
  function createStorage() {
    const tenant: Partial<TenancyContext> = {
      getTenant: jest
        .fn()
        .mockResolvedValue({ metadata: { baseCurrency: 'USD' } }),
    };
    const accounts = [{ id: 10 }, { id: 2 }];
    const repository: Partial<AccountRepository> = {
      getDependencyGraph: jest
        .fn()
        .mockResolvedValue(Account.toDependencyGraph(accounts)),
    };
    const account = {
      currencyCode: 'USD',
      findById: jest.fn().mockReturnThis(),
      whereNull: jest.fn().mockReturnThis(),
      patch: jest.fn().mockResolvedValue(0),
      changeAmount: jest.fn(),
      whereIn: jest.fn().mockResolvedValue(accounts),
    };
    const contact = {
      findById: jest.fn().mockResolvedValue({ currencyCode: 'USD' }),
      changeAmount: jest.fn(),
    };
    const insertAndFetch = jest.fn().mockResolvedValue({ id: 1 });
    const sink: Partial<LedgerClickHouseSink> = {
      onLedgerCommitted: jest.fn(),
    };

    /** Wraps a query double in the tenant model factory used by ledger storage. */
    const model = (query: object) =>
      jest.fn().mockReturnValue({ query: jest.fn().mockReturnValue(query) });

    const service = new LedgerStorageService(
      new LedgerContactsBalanceStorage(
        tenant as TenancyContext,
        model(contact),
        model(account),
      ),
      new LedegrAccountsStorage(
        tenant as TenancyContext,
        repository as AccountRepository,
        model(account),
      ),
      new LedgerEntriesStorageService(model({ insertAndFetch }), jest.fn()),
      jest.fn(),
      jest.fn(),
      sink as LedgerClickHouseSink,
      new EventEmitter2(),
    );
    return { service, insertAndFetch, account, contact, sink };
  }

  /** Stops before the second journal line or any balance changes. */
  it('rejects the first failed journal insert', async () => {
    const { service, insertAndFetch, account } = createStorage();
    const error = new Error('Insert failed');
    insertAndFetch.mockRejectedValueOnce(error);

    await expect(service.commit(ledger)).rejects.toBe(error);
    expect(insertAndFetch).toHaveBeenCalledTimes(1);
    expect(account.patch).not.toHaveBeenCalled();
  });

  /** Simulates a deadlock on the first account in numeric lock order. */
  it('stops all balance writes after an account update fails', async () => {
    const { service, account, contact } = createStorage();
    const error = new Error('Deadlock');
    account.patch.mockRejectedValueOnce(error);

    await expect(service.commit(ledger)).rejects.toBe(error);
    expect(account.findById).toHaveBeenNthCalledWith(1, 2);
    expect(account.patch).toHaveBeenCalledTimes(1);
    expect(account.changeAmount).not.toHaveBeenCalled();
    expect(contact.changeAmount).not.toHaveBeenCalled();
  });

  /** Rejects a failed contact update before reporting a successful commit. */
  it('stops after the first failed contact balance update', async () => {
    const { service, contact, sink } = createStorage();
    const error = new Error('Contact update failed');
    contact.changeAmount.mockRejectedValueOnce(error);

    await expect(service.commit(ledger)).rejects.toBe(error);
    expect(contact.changeAmount).toHaveBeenCalledTimes(1);
    expect(sink.onLedgerCommitted).not.toHaveBeenCalled();
  });
});

describe('LedgerStorageService', () => {
  it('rejects deleting a journal entry that is part of a reconciliation', async () => {
    const accountTransactionModel = jest.fn(() => ({
      query: () => ({
        whereIn: () => ({
          forUpdate: () => ({
            select: jest.fn().mockResolvedValue([]),
          }),
        }),
      }),
    }));
    const reconciliationTransactionModel = jest.fn(() => ({
      query: () => ({
        whereIn: () => ({
          select: () => ({
            forUpdate: jest.fn().mockReturnThis(),
            first: jest.fn().mockResolvedValue({ reconciliationId: 7 }),
          }),
        }),
      }),
    }));
    const ledgerEntriesService = { deleteEntries: jest.fn() };

    const service = new LedgerStorageService(
      {} as any,
      {} as any,
      ledgerEntriesService as any,
      accountTransactionModel as any,
      reconciliationTransactionModel as any,
      {} as any,
      new EventEmitter2(),
    );

    const ledger = new Ledger([{ entryId: 1001 } as any]);

    await expect(service.delete(ledger)).rejects.toMatchObject({
      errorType: 'BANK_RECONCILIATION_TRANSACTION_LOCKED',
      payload: { reconciliationId: 7 },
    });
    expect(ledgerEntriesService.deleteEntries).not.toHaveBeenCalled();
  });

  it('does not revert balances again when another delete already removed the entries', async () => {
    // The plain read sees the snapshot with the rows another transaction
    // already deleted and committed; the locking read sees the latest rows.
    const staleRow = {
      id: 1001,
      accountId: 10,
      credit: 0,
      debit: 100,
      basis: 'accrual',
      account: { accountNormal: 'debit' },
    };
    const queryBuilder = () => {
      let locked = false;
      const builder: any = {
        modify: () => builder,
        whereIn: () => builder,
        withGraphFetched: () => builder,
        select: () => builder,
        forUpdate: () => {
          locked = true;
          return builder;
        },
        then: (resolve: any, reject: any) =>
          Promise.resolve(locked ? [] : [staleRow]).then(resolve, reject),
      };
      return builder;
    };
    const accountTransactionModel = jest.fn(() => ({ query: queryBuilder }));
    const reconciliationTransactionModel = jest.fn(() => ({
      query: () => ({
        whereIn: () => ({
          select: () => ({
            forUpdate: jest.fn().mockReturnThis(),
            first: jest.fn().mockResolvedValue(undefined),
          }),
        }),
      }),
    }));
    const ledgerEntriesService = { deleteEntries: jest.fn() };
    const ledgerAccountsBalance = { saveAccountsBalance: jest.fn() };
    const ledgerContactsBalance = { saveContactsBalance: jest.fn() };
    const ledgerClickHouseSink = { onLedgerDeleted: jest.fn() };

    const service = new LedgerStorageService(
      ledgerContactsBalance as any,
      ledgerAccountsBalance as any,
      ledgerEntriesService as any,
      accountTransactionModel as any,
      reconciliationTransactionModel as any,
      ledgerClickHouseSink as any,
      new EventEmitter2(),
    );

    await service.deleteByReference(1, 'Journal');

    const ledger = ledgerAccountsBalance.saveAccountsBalance.mock.calls[0][0];
    expect(ledger.getEntries()).toEqual([]);
    expect(ledgerClickHouseSink.onLedgerDeleted).toHaveBeenCalledWith([]);
  });
});
