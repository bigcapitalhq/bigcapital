import { EventEmitter2 } from '@nestjs/event-emitter';
import { Ledger } from './Ledger';
import { LedgerStorageService } from './LedgerStorage.service';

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

  describe('analytics deltas', () => {
    const makeService = () => {
      const ledgerClickHouseSink = {
        onLedgerCommitted: jest.fn(),
        onLedgerDeleted: jest.fn(),
      };
      const service = new LedgerStorageService(
        { saveContactsBalance: jest.fn() } as any,
        { saveAccountsBalance: jest.fn() } as any,
        { saveEntries: jest.fn() } as any,
        {} as any,
        {} as any,
        ledgerClickHouseSink as any,
        new EventEmitter2(),
      );
      return { service, ledgerClickHouseSink };
    };
    const makeTrx = () =>
      ({
        commit: jest.fn(() => Promise.resolve()),
        rollback: jest.fn(() => Promise.resolve()),
      }) as any;

    it('queues the ledger deltas only once the transaction commits', async () => {
      const { service, ledgerClickHouseSink } = makeService();
      const ledger = new Ledger([]);

      const rolledBackTrx = makeTrx();
      await service.commit(ledger, rolledBackTrx);
      await rolledBackTrx.rollback();
      expect(ledgerClickHouseSink.onLedgerCommitted).not.toHaveBeenCalled();

      const committedTrx = makeTrx();
      await service.commit(ledger, committedTrx);
      expect(ledgerClickHouseSink.onLedgerCommitted).not.toHaveBeenCalled();

      await committedTrx.commit();
      expect(ledgerClickHouseSink.onLedgerCommitted).toHaveBeenCalledTimes(1);
      expect(ledgerClickHouseSink.onLedgerCommitted).toHaveBeenCalledWith(
        ledger,
      );
    });

    it('does not queue the ledger deltas when the COMMIT query fails', async () => {
      const { service, ledgerClickHouseSink } = makeService();
      // Knex resolves commit() even when the COMMIT query fails and rejects
      // the transaction execution promise instead.
      const failedTrx = {
        ...makeTrx(),
        executionPromise: Promise.reject(new Error('Connection lost')),
      } as any;
      failedTrx.executionPromise.catch(() => {});

      await service.commit(new Ledger([]), failedTrx);
      await failedTrx.commit();

      expect(ledgerClickHouseSink.onLedgerCommitted).not.toHaveBeenCalled();
    });
  });
});
