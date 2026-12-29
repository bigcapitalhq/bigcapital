import { events } from '@/common/events/events';
import { DeletePaymentReceivedService } from './DeletePaymentReceived.service';

const buildService = () => {
  const state = { paymentExists: true };
  const payment = {
    id: 7,
    entries: [{ invoiceId: 10, paymentAmount: 100 }],
  };

  // Only a `forUpdate` read inside a transaction holds the row until that transaction ends.
  let rowLock: Promise<void> = Promise.resolve();
  const acquireRowLock = (trx: any) => {
    const previousLock = rowLock;
    rowLock = new Promise((resolve) => {
      trx.releaseLock = resolve;
    });
    return previousLock;
  };

  const buildPaymentQuery = (trx?: any) => {
    let locksRow = false;
    const query: any = {
      withGraphFetched: jest.fn(() => query),
      findById: jest.fn(() => query),
      forUpdate: jest.fn(() => {
        locksRow = true;
        return query;
      }),
      throwIfNotFound: jest.fn(async () => {
        if (locksRow && trx) {
          await acquireRowLock(trx);
        }
        if (!state.paymentExists) {
          throw new Error('NotFoundError');
        }
        return payment;
      }),
      delete: jest.fn(() => {
        const deleted = state.paymentExists ? 1 : 0;
        state.paymentExists = false;
        return Promise.resolve(deleted);
      }),
    };
    return query;
  };
  const paymentReceiveModel = jest.fn(() => ({
    query: jest.fn((trx?: any) => buildPaymentQuery(trx)),
  }));

  const entriesQuery: any = {
    where: jest.fn(() => entriesQuery),
    delete: jest.fn(() => Promise.resolve(1)),
  };
  const paymentReceiveEntryModel = jest.fn(() => ({
    query: jest.fn(() => entriesQuery),
  }));

  const eventPublisher = { emitAsync: jest.fn(() => Promise.resolve()) };

  // Runs transactions side by side and releases the row lock when each one ends.
  const uow = {
    withTransaction: jest.fn(async (work: any) => {
      const trx = { releaseLock: () => {} };
      try {
        return await work(trx);
      } finally {
        trx.releaseLock();
      }
    }),
  };

  const service = new DeletePaymentReceivedService(
    eventPublisher as any,
    uow as any,
    {
      validatePaymentNotReconciled: jest.fn().mockResolvedValue(undefined),
    } as any,
    paymentReceiveModel as any,
    paymentReceiveEntryModel as any,
  );

  return { service, eventPublisher };
};

describe('DeletePaymentReceivedService', () => {
  it('reverses the payment only once when two deletes overlap', async () => {
    const { service, eventPublisher } = buildService();

    const results = await Promise.allSettled([
      service.deletePaymentReceive(7),
      service.deletePaymentReceive(7),
    ]);

    expect(results.map((result) => result.status)).toEqual([
      'fulfilled',
      'rejected',
    ]);
    const deletedEvents = eventPublisher.emitAsync.mock.calls.filter(
      ([eventName]: any) => eventName === events.paymentReceive.onDeleted,
    );
    expect(deletedEvents).toHaveLength(1);
  });
});
