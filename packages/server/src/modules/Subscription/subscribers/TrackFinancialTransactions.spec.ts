import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { FreeTransactionUsageService } from '../access/FreeTransactionUsage.service';
import { TrackFinancialTransactions } from './TrackFinancialTransactions';

/** Exercises the production document event bindings against a shared counter. */
describe('TrackFinancialTransactions', () => {
  const track = jest.fn();
  const trackEdit = jest.fn();
  const trackDelete = jest.fn();
  const beginBatch = jest.fn();
  const finishBatch = jest.fn();
  const trx = {};
  let moduleRef: TestingModule;
  let emitter: EventEmitter2;

  /** Installs the registered listeners so each event uses Nest's error handling. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        TrackFinancialTransactions,
        {
          provide: FreeTransactionUsageService,
          useValue: { track, trackEdit, trackDelete, beginBatch, finishBatch },
        },
      ],
    }).compile();
    await moduleRef.init();
    emitter = moduleRef.get(EventEmitter2);
  });

  /** Releases the event listeners after all cases. */
  afterAll(async () => {
    await moduleRef.close();
  });

  /** Keeps assertions independent across document types. */
  beforeEach(() => {
    track.mockClear();
    trackEdit.mockClear();
    trackDelete.mockClear();
    beginBatch.mockClear();
    finishBatch.mockClear();
  });

  /** Imports surface allowance errors before the importer commits its rows. */
  it('waits for the batch check after all import rows have been processed', async () => {
    const payload = { trx, preview: false };
    await emitter.emitAsync(events.import.onProcessing, payload);
    expect(beginBatch).toHaveBeenCalledWith(trx);
    await emitter.emitAsync(events.bill.onCreated, { trx, bill: { id: 8 } });
    expect(finishBatch).not.toHaveBeenCalled();
    const error = new Error('Allowance exceeded');
    finishBatch.mockRejectedValueOnce(error);
    await expect(
      emitter.emitAsync(events.import.onProcessed, payload),
    ).rejects.toBe(error);
    expect(finishBatch).toHaveBeenCalledWith(trx, false);
  });

  it.each([
    ['SaleInvoice', 'saleInvoice', events.saleInvoice],
    ['SaleEstimate', 'saleEstimate', events.saleEstimate],
    ['SaleReceipt', 'saleReceipt', events.saleReceipt],
    ['PaymentReceive', 'paymentReceive', events.paymentReceive],
    ['CreditNote', 'creditNote', events.creditNote],
    ['Bill', 'bill', events.bill],
    ['BillPayment', 'billPayment', events.billPayment],
    ['Expense', 'expense', events.expenses],
    ['VendorCredit', 'vendorCredit', events.vendorCredit],
    ['ManualJournal', 'manualJournal', events.manualJournals],
    ['InventoryAdjustment', 'inventoryAdjustment', events.inventoryAdjustment],
    ['WarehouseTransfer', 'warehouseTransfer', events.warehouseTransfer],
  ] as const)(
    'tracks %s creation and deletion under the same key and checks access on edits',
    /**
     * An edit can be the first event observed for a historical document.
     */
    async (type, key, source) => {
      const payload = {
        trx,
        [key]: { id: 7, entries: [{ id: 1 }, { id: 2 }] },
      };
      await emitter.emitAsync(source.onEdited, payload);
      expect(trackEdit).toHaveBeenCalledWith(trx);
      expect(track).not.toHaveBeenCalled();
      await emitter.emitAsync(source.onCreated, payload);
      expect(track.mock.calls).toEqual([[trx, type, 7]]);
      expect(trackDelete).not.toHaveBeenCalled();

      const deleted =
        key === 'warehouseTransfer'
          ? { oldWarehouseTransfer: { id: 7 } }
          : { [`${key}Id`]: 7 };
      await emitter.emitAsync(source.onDeleted, { trx, ...deleted });
      expect(trackDelete.mock.calls).toEqual([[trx, type, 7]]);
    },
  );

  /** The quick adjustment command uses a distinct creation event. */
  it('tracks quick inventory adjustments', async () => {
    await emitter.emitAsync(events.inventoryAdjustment.onQuickCreated, {
      trx,
      inventoryAdjustment: { id: 12 },
    });
    expect(track).toHaveBeenCalledWith(trx, 'InventoryAdjustment', 12);
  });

  /** A refund is a separate financial transaction from the original credit. */
  it('uses the refund id for both customer and vendor refunds', async () => {
    await emitter.emitAsync(events.creditNote.onRefundCreated, {
      trx,
      creditNote: { id: 1 },
      refundCreditNote: { id: 7 },
    });
    await emitter.emitAsync(events.vendorCredit.onRefundCreated, {
      trx,
      vendorCredit: { id: 1 },
      refundVendorCredit: { id: 7 },
    });
    expect(track.mock.calls).toEqual([
      [trx, 'RefundCreditNote', 7],
      [trx, 'RefundVendorCredit', 7],
    ]);
    await emitter.emitAsync(events.creditNote.onRefundDeleted, {
      trx,
      refundCreditId: 7,
    });
    await emitter.emitAsync(events.vendorCredit.onRefundDeleted, {
      trx,
      refundCreditId: 7,
    });
    expect(trackDelete.mock.calls).toEqual(track.mock.calls);
  });

  /** Related records and lifecycle events do not consume additional slots. */
  it('ignores contacts, publishing, pending deletions and generated stock entries', async () => {
    await emitter.emitAsync(events.customers.onCreated, { trx });
    await emitter.emitAsync(events.saleInvoice.onPublished, { trx });
    await emitter.emitAsync(events.saleInvoice.onDelete, {
      trx,
      saleInvoiceId: 7,
    });
    await emitter.emitAsync(events.saleInvoice.onDeleting, {
      trx,
      saleInvoiceId: 7,
    });
    await emitter.emitAsync(events.inventory.onInventoryTransactionsCreated, {
      trx,
    });
    expect(track).not.toHaveBeenCalled();
    expect(trackDelete).not.toHaveBeenCalled();
  });

  /** A failed check must abort the document transaction. */
  it('propagates counter failures to the writer', async () => {
    const error = new Error('Counter unavailable');
    track.mockImplementationOnce(
      /**
       * Simulates a failed counter registration.
       */
      async () => {
        throw error;
      },
    );
    await expect(
      emitter.emitAsync(events.bill.onCreated, { trx, bill: { id: 8 } }),
    ).rejects.toBe(error);
    trackDelete.mockImplementationOnce(
      /**
       * Simulates an unavailable counter during deletion.
       */
      async () => {
        throw error;
      },
    );
    await expect(
      emitter.emitAsync(events.bill.onDeleted, { trx, billId: 8 }),
    ).rejects.toBe(error);
  });
});
