import { CountryCode } from 'plaid';
import { PlaidUpdateTransactions } from './PlaidUpdateTransactions';

describe('PlaidUpdateTransactions', () => {
  function setup() {
    const plaidItemModel = (() => ({
      query: () => ({
        findOne: () => ({
          forUpdate: () =>
            Promise.resolve({
              plaidItemId: 'item-id',
              isPaused: false,
              plaidAccessToken: 'access-token',
              lastCursor: 'cursor',
            }),
        }),
      }),
    })) as any;
    const plaidSync = {
      syncPlaidItemInstitution: jest.fn().mockResolvedValue(undefined),
      syncBankAccounts: jest.fn().mockResolvedValue(undefined),
      syncRemoveTransactions: jest.fn().mockResolvedValue(undefined),
      syncAccountsTransactions: jest.fn().mockResolvedValue(undefined),
      syncTransactionsCursor: jest.fn().mockResolvedValue(undefined),
      updateLastFeedsUpdatedAt: jest.fn().mockResolvedValue(undefined),
      updateAccountsFeedsActive: jest.fn().mockResolvedValue(undefined),
      updateAccountsBankBalance: jest.fn().mockResolvedValue(undefined),
    };
    const plaidClient = {
      transactionsSync: jest.fn().mockResolvedValue({
        data: {
          added: [],
          modified: [],
          removed: [],
          has_more: false,
          next_cursor: 'next-cursor',
        },
      }),
      accountsGet: jest.fn().mockResolvedValue({
        data: { accounts: [], item: { institution_id: 'ins_1' } },
      }),
      institutionsGetById: jest
        .fn()
        .mockResolvedValue({ data: { institution: {} } }),
    };
    const configService = {
      get: jest.fn((key: string) =>
        key === 'plaid.countryCodes'
          ? [CountryCode.Us, CountryCode.Ca]
          : undefined,
      ),
    };
    const emitter = { emit: jest.fn() };
    const service = new PlaidUpdateTransactions(
      emitter as any,
      plaidSync as any,
      {
        withTransaction: jest.fn(
          /** Exercise the import wrapper with a mock transaction. */
          (work) => work(undefined),
        ),
      } as any,
      plaidItemModel,
      plaidClient as any,
      configService as any,
    );
    return { service, plaidClient, plaidSync, emitter };
  }

  it('rejects a failed page without importing partial results or advancing the cursor', async () => {
    const { service, plaidClient, plaidSync, emitter } = setup();
    const error = new Error('Plaid request failed');
    plaidClient.transactionsSync
      .mockResolvedValueOnce({
        data: {
          added: [{ transaction_id: 'txn-1' }],
          modified: [],
          removed: [],
          has_more: true,
          next_cursor: 'page-2',
        },
      })
      .mockRejectedValueOnce(error);

    await expect(service.updateTransactions('item-id')).rejects.toBe(error);

    expect(emitter.emit.mock.calls).toEqual([['onPlaidSyncFailed']]);
    expect(plaidClient.accountsGet).not.toHaveBeenCalled();
    expect(plaidSync.syncAccountsTransactions).not.toHaveBeenCalled();
    expect(plaidSync.syncTransactionsCursor).not.toHaveBeenCalled();
    expect(plaidSync.updateLastFeedsUpdatedAt).not.toHaveBeenCalled();
  });

  it('uses configured country codes for institution lookup', async () => {
    const { service, plaidClient, plaidSync, emitter } = setup();

    await service.updateTransactions('item-id');

    expect(emitter.emit.mock.calls).toEqual([
      ['onPlaidSyncCompleted', { trx: undefined }],
    ]);
    expect(plaidClient.institutionsGetById).toHaveBeenCalledWith({
      institution_id: 'ins_1',
      country_codes: [CountryCode.Us, CountryCode.Ca],
      options: { include_optional_metadata: true },
    });
    expect(plaidSync.syncPlaidItemInstitution).toHaveBeenCalledWith(
      expect.objectContaining({ plaidItemId: 'item-id' }),
      {},
      undefined,
    );
  });
});
