import type { AccountRepository } from '../Accounts/repositories/Account.repository';
import type { TenancyContext } from '../Tenancy/TenancyContext.service';
import { Ledger } from './Ledger';
import { LedgerContactsBalanceStorage } from './LedgerContactStorage.service';
import { LedgerEntriesStorageService } from './LedgerEntriesStorage.service';
import { LedegrAccountsStorage } from './LedgetAccountStorage.service';

/** A worker failure must reach the caller before a posting can commit. */
describe('Ledger storage queues', () => {
  const ledger = new Ledger([
    {
      accountId: 1,
      contactId: 2,
      accountNormal: 'debit',
      debit: 10,
      credit: 0,
      currencyCode: 'USD',
      exchangeRate: 1,
      transactionType: 'SaleInvoice',
      transactionId: 3,
      date: '2026-01-01',
      index: 0,
    },
  ]);
  const deadlock = new Error('ER_LOCK_DEADLOCK');
  const failingModel = jest.fn().mockReturnValue({
    query: jest.fn().mockReturnValue({
      insertAndFetch: jest.fn().mockRejectedValue(deadlock),
      findById: jest.fn().mockRejectedValue(deadlock),
    }),
  });

  /** Runs a rejected insert through the real entry queue. */
  it('propagates a ledger entry insert failure', async () => {
    const storage = new LedgerEntriesStorageService(failingModel, jest.fn());
    await expect(storage.saveEntries(ledger)).rejects.toBe(deadlock);
  });

  /** Resolves account dependencies before failing inside the balance worker. */
  it('propagates an account balance worker failure', async () => {
    const repository = {
      getDependencyGraph: jest.fn().mockResolvedValue({
        dependantsOf: jest.fn().mockReturnValue([]),
      }),
    } as unknown as AccountRepository;
    const storage = new LedegrAccountsStorage(
      {} as TenancyContext,
      repository,
      failingModel,
    );
    await expect(storage.saveAccountsBalance(ledger)).rejects.toBe(deadlock);
  });

  /** Runs a rejected contact lookup through the real contact queue. */
  it('propagates a contact balance worker failure', async () => {
    const storage = new LedgerContactsBalanceStorage(
      {} as TenancyContext,
      failingModel,
      jest.fn(),
    );
    await expect(storage.saveContactsBalance(ledger)).rejects.toBe(deadlock);
  });
});
