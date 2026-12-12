import type { Job } from 'bullmq';
import type { PlaidFetchTransitonsEventPayload } from '../types/BankingPlaid.types';
import { PlaidFetchTransactionsProcessor } from './PlaidFetchTransactionsJob';

describe('PlaidFetchTransactionsProcessor', () => {
  const job = {
    data: { plaidItemId: 'item-id' },
  } as Job<PlaidFetchTransitonsEventPayload>;

  function setup() {
    const setupPlaidTenant = jest.fn(
      async (_id: string, sync: (tenantId: number) => Promise<void>) =>
        sync(17),
    );
    const updateTransactions = jest.fn();
    const emitNewTransactionsData = jest.fn();
    const processor = new PlaidFetchTransactionsProcessor(
      { updateTransactions } as any,
      { setupPlaidTenant } as any,
      { emitNewTransactionsData } as any,
    );
    return {
      processor,
      setupPlaidTenant,
      updateTransactions,
      emitNewTransactionsData,
    };
  }

  it('propagates tenant setup failures to BullMQ without starting the import', async () => {
    const {
      processor,
      setupPlaidTenant,
      updateTransactions,
      emitNewTransactionsData,
    } = setup();
    const error = new Error('Tenant unavailable');
    setupPlaidTenant.mockRejectedValueOnce(error);

    await expect(processor.process(job)).rejects.toBe(error);

    expect(updateTransactions).not.toHaveBeenCalled();
    expect(emitNewTransactionsData).not.toHaveBeenCalled();
  });

  it('propagates import failures to BullMQ and only notifies after a successful retry', async () => {
    const { processor, updateTransactions, emitNewTransactionsData } = setup();
    const error = new Error('Import failed');
    updateTransactions.mockRejectedValueOnce(error).mockResolvedValueOnce({});

    await expect(processor.process(job)).rejects.toBe(error);
    expect(emitNewTransactionsData).not.toHaveBeenCalled();

    await processor.process(job);
    expect(updateTransactions).toHaveBeenCalledWith('item-id');
    expect(emitNewTransactionsData).toHaveBeenCalledTimes(1);
    expect(emitNewTransactionsData).toHaveBeenCalledWith(17);
  });
});
