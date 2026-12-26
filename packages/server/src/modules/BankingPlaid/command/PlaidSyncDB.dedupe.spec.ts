import { PlaidSyncDb } from './PlaidSyncDB';

const plaidTrx = (id: string, amount: number, extra: any = {}) =>
  ({
    transaction_id: id,
    account_id: 'plaid-card',
    date: '2026-11-27',
    amount,
    name: 'Corner Coffee',
    iso_currency_code: 'USD',
    pending: false,
    pending_transaction_id: null,
    payment_meta: {},
    ...extra,
  }) as any;

const setup = (existingRows: any[]) => {
  const create = jest.fn().mockResolvedValue({});
  const patch = jest.fn().mockResolvedValue(1);
  const findById = jest.fn(() => ({ patch }));
  const withGraphFetched = jest.fn().mockResolvedValue(existingRows);
  const whereIn = jest.fn(() => ({ withGraphFetched }));
  const emitAsync = jest.fn().mockResolvedValue([]);
  const account = { id: 10 };

  const syncDb = new PlaidSyncDb(
    {} as any,
    { create } as any,
    {} as any,
    { emitAsync } as any,
    (() => ({
      query: () => ({
        findOne: () => ({ throwIfNotFound: () => Promise.resolve(account) }),
      }),
    })) as any,
    (() => ({})) as any,
    (() => ({ query: () => ({ whereIn, findById }) })) as any,
  );
  return { syncDb, create, patch, findById, whereIn };
};

describe('PlaidSyncDb.syncAccountTranactions (Plaid modified transactions)', () => {
  it('inserts new transactions', async () => {
    const { syncDb, create, patch } = setup([]);
    await syncDb.syncAccountTranactions(1 as any, [plaidTrx('A1', 42.5)]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({
      plaidTransactionId: 'A1',
      amount: -42.5,
      accountId: 10,
    });
    expect(patch).not.toHaveBeenCalled();
  });

  it('does not insert a transaction that is already stored (Plaid "modified")', async () => {
    const { syncDb, create, patch } = setup([
      {
        id: 260,
        plaidTransactionId: 'A1',
        date: new Date(2026, 10, 27),
        amount: -42.5,
        description: 'Corner Coffee',
        payee: null,
        referenceNo: null,
        pending: false,
        categorized: false,
        matchedBankTransactions: [{ id: 75 }],
      },
    ]);
    await syncDb.syncAccountTranactions(1 as any, [plaidTrx('A1', 42.5)]);
    expect(create).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });

  it('updates an unmatched stored line with the modified values', async () => {
    const { syncDb, create, patch, findById } = setup([
      {
        id: 300,
        plaidTransactionId: 'A1',
        date: '2026-11-27',
        amount: -42.5,
        description: 'CORNER COFFEE PENDING',
        payee: null,
        referenceNo: null,
        pending: false,
        categorized: false,
        matchedBankTransactions: [],
      },
    ]);
    await syncDb.syncAccountTranactions(1 as any, [plaidTrx('A1', 80.1)]);
    expect(create).not.toHaveBeenCalled();
    expect(findById).toHaveBeenCalledWith(300);
    expect(patch).toHaveBeenCalledWith({
      amount: -80.1,
      description: 'Corner Coffee',
    });
  });

  it('treats Plaid ids that differ only by case as different transactions', async () => {
    // The database may return "...kV" for a lookup of "...KV" (case-insensitive collation).
    const { syncDb, create } = setup([
      {
        id: 6,
        plaidTransactionId: 'X96KV',
        date: '2026-08-25',
        amount: -10,
        description: 'Corner Coffee',
        categorized: true,
        matchedBankTransactions: [],
      },
    ]);
    await syncDb.syncAccountTranactions(1 as any, [plaidTrx('X96kV', 48)]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({
      plaidTransactionId: 'X96kV',
    });
  });

  it('stores a transaction once when Plaid lists it as added and modified in one sync', async () => {
    const { syncDb, create } = setup([]);
    await syncDb.syncAccountTranactions(1 as any, [
      plaidTrx('B2', 10),
      plaidTrx('B2', 12),
    ]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({ amount: -12 });
  });
});
