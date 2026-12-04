import { events } from '@/common/events/events';
import { DeletePaymentReceivedService } from './DeletePaymentReceived.service';

const buildService = () => {
  const state = { paymentExists: true };
  const payment = {
    id: 7,
    entries: [{ invoiceId: 10, paymentAmount: 100 }],
  };

  const buildPaymentQuery = () => {
    const query: any = {
      withGraphFetched: jest.fn(() => query),
      findById: jest.fn(() => query),
      forUpdate: jest.fn(() => query),
      throwIfNotFound: jest.fn(() =>
        state.paymentExists
          ? Promise.resolve(payment)
          : Promise.reject(new Error('NotFoundError')),
      ),
      delete: jest.fn(() => {
        const deleted = state.paymentExists ? 1 : 0;
        state.paymentExists = false;
        return Promise.resolve(deleted);
      }),
    };
    return query;
  };
  const paymentReceiveModel = jest.fn(() => ({
    query: jest.fn(() => buildPaymentQuery()),
  }));

  const entriesQuery: any = {
    where: jest.fn(() => entriesQuery),
    delete: jest.fn(() => Promise.resolve(1)),
  };
  const paymentReceiveEntryModel = jest.fn(() => ({
    query: jest.fn(() => entriesQuery),
  }));

  const eventPublisher = { emitAsync: jest.fn(() => Promise.resolve()) };

  // Serializes transactions like row locks held until commit.
  let lock: Promise<any> = Promise.resolve();
  const uow = {
    withTransaction: jest.fn((work: any, trx: any) => {
      const run = lock.then(() => work(trx ?? { id: 'generated-trx' }));
      lock = run.catch(() => undefined);
      return run;
    }),
  };

  const service = new DeletePaymentReceivedService(
    eventPublisher as any,
    uow as any,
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
