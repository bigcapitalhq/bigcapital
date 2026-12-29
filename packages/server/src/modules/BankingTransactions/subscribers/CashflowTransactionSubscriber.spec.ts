import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { BankTransactionAutoIncrement } from '../commands/BankTransactionAutoIncrement.service';
import { BankTransactionGLEntriesService } from '../commands/BankTransactionGLEntries';
import { BankingTransactionGLEntriesSubscriber } from './CashflowTransactionSubscriber';

/** Exercises error propagation through Nest's cashflow creation listeners. */
describe('BankingTransactionGLEntriesSubscriber', () => {
  let moduleRef: TestingModule;
  const writeJournalEntries = jest.fn();
  const incrementNextTransactionNumber = jest.fn();
  const trx = {};

  /** Registers the subscriber with controllable ledger and numbering services. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        BankingTransactionGLEntriesSubscriber,
        {
          provide: BankTransactionGLEntriesService,
          useValue: { writeJournalEntries },
        },
        {
          provide: BankTransactionAutoIncrement,
          useValue: { incrementNextTransactionNumber },
        },
      ],
    }).compile();
    await moduleRef.init();
  });

  beforeEach(jest.clearAllMocks);

  /** Releases the event listeners after the suite. */
  afterAll(async () => {
    await moduleRef.close();
  });

  /** Emits the same transaction context that the creation command awaits. */
  const emitCreated = (isPublished: boolean) =>
    moduleRef
      .get(EventEmitter2)
      .emitAsync(events.cashflow.onTransactionCreated, {
        cashflowTransaction: { id: 42, isPublished },
        trx,
      });

  it.each([
    ['journal posting', writeJournalEntries],
    ['numbering', incrementNextTransactionNumber],
  ] as const)(
    'propagates a %s failure to the creation command',
    /** Both listeners share the transaction and either can abort creation. */
    async (step, operation) => {
      const error = new Error(`Failed during ${step}`);
      operation.mockRejectedValueOnce(error);

      await expect(emitCreated(true)).rejects.toBe(error);
      expect(writeJournalEntries).toHaveBeenCalledWith(42, trx);
      expect(incrementNextTransactionNumber).toHaveBeenCalledWith(trx);
    },
  );

  /** Drafts still participate in numbering without posting to the ledger. */
  it('numbers a draft without writing journal entries', async () => {
    await emitCreated(false);
    expect(writeJournalEntries).not.toHaveBeenCalled();
    expect(incrementNextTransactionNumber).toHaveBeenCalledTimes(1);
    expect(incrementNextTransactionNumber).toHaveBeenCalledWith(trx);
  });
});
