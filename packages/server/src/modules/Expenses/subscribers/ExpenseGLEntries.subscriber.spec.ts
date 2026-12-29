import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { ExpensesWriteGLSubscriber } from './ExpenseGLEntries.subscriber';
import { ExpenseGLEntriesStorageService } from './ExpenseGLEntriesStorage.sevice';

/** Exercises Nest's error handling for the expense ledger listeners. */
describe('ExpensesWriteGLSubscriber', () => {
  let moduleRef: TestingModule;
  const storage = {
    writeExpenseGLEntries: jest.fn(),
    rewriteExpenseGLEntries: jest.fn(),
    revertExpenseGLEntries: jest.fn(),
  };

  /** Registers the real listeners with a controllable ledger service. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        ExpensesWriteGLSubscriber,
        { provide: ExpenseGLEntriesStorageService, useValue: storage },
      ],
    }).compile();
    await moduleRef.init();
  });

  /** Releases the event listeners after the suite. */
  afterAll(async () => {
    await moduleRef.close();
  });

  it.each([
    [events.expenses.onCreated, storage.writeExpenseGLEntries],
    [events.expenses.onPublished, storage.rewriteExpenseGLEntries],
    [events.expenses.onEdited, storage.rewriteExpenseGLEntries],
    [events.expenses.onDeleted, storage.revertExpenseGLEntries],
  ] as const)(
    'propagates ledger failures to the command awaiting %s',
    /**
     * Ensures a failed posting rejects the event in the command's transaction.
     */
    async (event, post) => {
      const expense = { id: 72, publishedAt: new Date() };
      const trx = {};
      const error = new Error('Ledger operation failed');
      post.mockRejectedValueOnce(error);

      const emitted = moduleRef.get(EventEmitter2).emitAsync(event, {
        expenseId: expense.id,
        expense,
        trx,
      });

      await expect(emitted).rejects.toBe(error);
      expect(post).toHaveBeenLastCalledWith(expense.id, trx);
    },
  );
});
