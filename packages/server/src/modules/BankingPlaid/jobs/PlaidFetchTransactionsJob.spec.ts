import type { Job } from 'bullmq';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { WORKFLOW_EVENT } from '@/modules/EventsTracker/workflow-events';
import type { PlaidFetchTransitonsEventPayload } from '../types/BankingPlaid.types';
import { PlaidFetchTransactionsProcessor } from './PlaidFetchTransactionsJob';

describe('PlaidFetchTransactionsProcessor', () => {
  const job = {
    data: { plaidItemId: 'item-id' },
    attemptsMade: 0,
    opts: { attempts: 3 },
  } as Job<PlaidFetchTransitonsEventPayload>;

  /** Use an isolated event bus and a verified workspace callback. */
  function setup() {
    const emitter = new EventEmitter2();
    const capture = jest.fn();
    emitter.on(WORKFLOW_EVENT, capture);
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
      emitter,
    );
    return {
      processor,
      capture,
      setupPlaidTenant,
      updateTransactions,
      emitNewTransactionsData,
    };
  }

  /** Active empty reads are successes, whereas paused or missing items are skipped. */
  it('sends aggregate counts once for a completed sync and skips idle jobs', async () => {
    const { processor, updateTransactions, capture } = setup();
    updateTransactions.mockResolvedValueOnce(null).mockResolvedValueOnce({
      addedCount: 0,
      modifiedCount: 0,
      removedCount: 0,
      accessToken: 'private',
    });
    await processor.process(job);
    expect(capture).not.toHaveBeenCalled();
    await processor.process(job);
    expect(capture.mock.calls).toEqual([
      [
        {
          event: 'Bank sync completed',
          tenantId: 17,
          properties: {
            provider: 'plaid',
            addedCount: 0,
            modifiedCount: 0,
            removedCount: 0,
          },
        },
      ],
    ]);
  });

  /** Failure counts exclude retry attempts, provider payloads and errors before owner resolution. */
  it('reports a sync failure only once retries are exhausted', async () => {
    const { processor, updateTransactions, capture } = setup();
    const error = new Error('private account');
    updateTransactions.mockRejectedValue(error);
    await expect(processor.process(job)).rejects.toBe(error);
    expect(capture).not.toHaveBeenCalled();
    await expect(
      processor.process({
        ...job,
        attemptsMade: 2,
      } as Job<PlaidFetchTransitonsEventPayload>),
    ).rejects.toBe(error);
    expect(capture.mock.calls).toEqual([
      [
        {
          event: 'Bank sync failed',
          tenantId: 17,
          properties: { provider: 'plaid' },
        },
      ],
    ]);
  });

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
