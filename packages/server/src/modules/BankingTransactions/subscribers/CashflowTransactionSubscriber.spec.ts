import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { BankTransactionAutoIncrement } from '../commands/BankTransactionAutoIncrement.service';
import { BankTransactionGLEntriesService } from '../commands/BankTransactionGLEntries';
import { BankingTransactionGLEntriesSubscriber } from './CashflowTransactionSubscriber';

/** Exercises error handling through Nest's actual event listeners. */
describe('BankingTransactionGLEntriesSubscriber', () => {
  let moduleRef: TestingModule;
  const writeJournalEntries = jest.fn();
  const incrementNextTransactionNumber = jest.fn();

  /** Registers both created-event handlers with controllable failures. */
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

  /** Releases the registered event listeners. */
  afterAll(async () => {
    await moduleRef.close();
  });

  it.each([
    ['journal posting', writeJournalEntries],
    ['number increment', incrementNextTransactionNumber],
  ] as const)(
    'rejects cashflow creation when %s fails',
    /** The command must receive the original failure so its transaction rolls back. */
    async (_, operation) => {
      const failure = new Error('ER_LOCK_DEADLOCK');
      operation.mockRejectedValueOnce(failure);
      const emitter = moduleRef.get(EventEmitter2);
      await expect(
        emitter.emitAsync(events.cashflow.onTransactionCreated, {
          cashflowTransaction: { id: 42, isPublished: true },
          trx: {},
        }),
      ).rejects.toBe(failure);
    },
  );
});
