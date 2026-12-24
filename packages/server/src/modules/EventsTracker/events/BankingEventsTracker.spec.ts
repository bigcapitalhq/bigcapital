import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { EventTrackerService } from '../EventTracker.service';
import { BankingEventsTracker } from './BankingEventsTracker';

/** Verify transaction routing and the complete set of bank fields sent to analytics. */
describe('BankingEventsTracker', () => {
  let moduleRef: TestingModule;
  let emitter: EventEmitter2;
  const trackEventAfterCommit = jest.fn();
  const trx = { executionPromise: Promise.resolve() };

  /** Use Nest's actual event registrations without accessing a database. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        BankingEventsTracker,
        { provide: EventTrackerService, useValue: { trackEventAfterCommit } },
      ],
    }).compile();
    await moduleRef.init();
    emitter = moduleRef.get(EventEmitter2);
  });

  /** Reset the deferred captures for each workflow. */
  afterEach(() => {
    trackEventAfterCommit.mockClear();
  });

  /** Remove the listeners when the suite completes. */
  afterAll(() => moduleRef.close());

  /** Plain ledger accounts and repeated transaction batches do not count as bank connections. */
  it('counts a new feed account once without its identifiers', async () => {
    await emitter.emitAsync(events.accounts.onCreated, { account: {}, trx });
    await emitter.emitAsync(events.accounts.onCreated, {
      account: { plaidAccountId: 'private', plaidItemId: 'private' },
      trx,
    });
    await emitter.emitAsync(events.plaid.onTransactionsSynced, { trx });
    expect(trackEventAfterCommit.mock.calls).toEqual([
      [
        trx,
        { event: 'Bank account connected', properties: { provider: 'plaid' } },
      ],
    ]);
  });

  /** Changes to an existing draft and cascaded voids must not inflate the funnel. */
  it('defers one event for each draft, completion and undo', async () => {
    const payload = {
      trx,
      reconciliation: { notes: 'private', difference: 12 },
    };
    await emitter.emitAsync(events.bankReconciliation.onCreated, payload);
    await emitter.emitAsync(events.bankReconciliation.onUpdated, payload);
    await emitter.emitAsync(events.bankReconciliation.onFinished, payload);
    await emitter.emitAsync(events.bankReconciliation.onUndone, {
      ...payload,
      voidedReconciliationIds: [31, 32],
    });
    expect(trackEventAfterCommit.mock.calls).toEqual([
      [trx, { event: 'Reconciliation started' }],
      [trx, { event: 'Reconciliation completed' }],
      [trx, { event: 'Reconciliation undone', properties: { voidedCount: 2 } }],
    ]);
  });
});
