import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { InventoryAdjustmentsGLEntries } from '../commands/ledger/InventoryAdjustmentsGLEntries';
import { InventoryAdjustmentsGLSubscriber } from './InventoryAdjustmentGL.subscriber';

/** Exercises the error handling of the registered adjustment listeners. */
describe('InventoryAdjustmentsGLSubscriber', () => {
  let moduleRef: TestingModule;
  const storage = {
    writeAdjustmentGLEntries: jest.fn(),
    revertAdjustmentGLEntries: jest.fn(),
  };

  /** Registers the subscriber with Nest's event emitter. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        InventoryAdjustmentsGLSubscriber,
        { provide: InventoryAdjustmentsGLEntries, useValue: storage },
      ],
    }).compile();
    await moduleRef.init();
  });

  /** Unregisters the event listeners. */
  afterAll(async () => {
    await moduleRef.close();
  });

  it.each([
    [
      events.inventoryAdjustment.onQuickCreated,
      storage.writeAdjustmentGLEntries,
    ],
    [events.inventoryAdjustment.onPublished, storage.writeAdjustmentGLEntries],
    [events.inventoryAdjustment.onEdited, storage.revertAdjustmentGLEntries],
    [events.inventoryAdjustment.onDeleting, storage.revertAdjustmentGLEntries],
  ] as const)(
    'propagates ledger failures to the command awaiting %s',
    /** Verifies that the original failure reaches the transaction owner. */
    async (event, post) => {
      const adjustment = { id: 42, type: 'increment', isPublished: true };
      const trx = {};
      const error = new Error('Ledger write failed');
      post.mockRejectedValueOnce(error);

      const emitted = moduleRef.get(EventEmitter2).emitAsync(event, {
        inventoryAdjustmentId: adjustment.id,
        inventoryAdjustment: adjustment,
        oldInventoryAdjustment: adjustment,
        trx,
      });

      await expect(emitted).rejects.toBe(error);
      expect(post).toHaveBeenLastCalledWith(adjustment.id, trx);
    },
  );
});
