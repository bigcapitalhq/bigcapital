import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { AutoIncrementManualJournal } from '../ManualJournals/commands/AutoIncrementManualJournal.service';
import { ManualJournalGLEntries } from '../ManualJournals/commands/ManualJournalGLEntries';
import { ManualJournalWriteGLSubscriber } from '../ManualJournals/commands/ManualJournalGLEntriesSubscriber';
import { PaymentReceivedIncrement } from '../PaymentReceived/commands/PaymentReceivedIncrement.service';
import { PaymentReceivedAutoIncrementSubscriber } from '../PaymentReceived/subscribers/PaymentReceivedAutoIncrementSubscriber';
import { SaleEstimateIncrement } from '../SaleEstimates/commands/SaleEstimateIncrement.service';
import { SaleEstimateAutoIncrementSubscriber } from '../SaleEstimates/subscribers/SaleEstimateAutoIncrementSubscriber';
import { SaleInvoiceIncrement } from '../SaleInvoices/commands/SaleInvoiceIncrement.service';
import { SaleInvoiceAutoIncrementSubscriber } from '../SaleInvoices/subscribers/SaleInvoiceAutoIncrementSubscriber';
import { SaleReceiptIncrement } from '../SaleReceipts/commands/SaleReceiptIncrement.service';
import { SaleReceiptAutoIncrementSubscriber } from '../SaleReceipts/subscribers/SaleReceiptAutoIncrementSubscriber';
import { SETTINGS_PROVIDER } from '../Settings/Settings.types';
import { VendorCreditAutoIncrementService } from '../VendorCredit/commands/VendorCreditAutoIncrement.service';
import { VendorCreditAutoSerialSubscriber } from '../VendorCredit/subscribers/VendorCreditAutoSerialSubscriber';
import { WarehouseTransferAutoIncrement } from '../WarehousesTransfers/commands/WarehouseTransferAutoIncrement';
import { WarehouseTransferAutoIncrementSubscriber } from '../WarehousesTransfers/susbcribers/WarehouseTransferAutoIncrementSubscriber';
import { AutoIncrementOrdersService } from './AutoIncrementOrders.service';

/** Exercises each creation event through its numbering service and settings store. */
describe('Document numbering subscribers', () => {
  let moduleRef: TestingModule;
  const settings = { get: jest.fn(), set: jest.fn(), save: jest.fn() };
  const loadSettings = jest.fn().mockResolvedValue(settings);

  /** Registers the production listeners and isolates the settings persistence boundary. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        { provide: SETTINGS_PROVIDER, useValue: loadSettings },
        { provide: ManualJournalGLEntries, useValue: {} },
        AutoIncrementOrdersService,
        AutoIncrementManualJournal,
        ManualJournalWriteGLSubscriber,
        PaymentReceivedIncrement,
        PaymentReceivedAutoIncrementSubscriber,
        SaleEstimateIncrement,
        SaleEstimateAutoIncrementSubscriber,
        SaleInvoiceIncrement,
        SaleInvoiceAutoIncrementSubscriber,
        SaleReceiptIncrement,
        SaleReceiptAutoIncrementSubscriber,
        VendorCreditAutoIncrementService,
        VendorCreditAutoSerialSubscriber,
        WarehouseTransferAutoIncrement,
        WarehouseTransferAutoIncrementSubscriber,
      ],
    }).compile();
    await moduleRef.init();
  });

  beforeEach(jest.clearAllMocks);

  /** Removes the event listeners after the suite. */
  afterAll(async () => {
    await moduleRef.close();
  });

  it.each([
    [events.manualJournals.onCreated, 'manual_journals'],
    [events.paymentReceive.onCreated, 'payment_receives'],
    [events.saleEstimate.onCreated, 'sales_estimates'],
    [events.saleInvoice.onCreated, 'sales_invoices'],
    [events.saleReceipt.onCreated, 'sales_receipts'],
    [events.vendorCredit.onCreated, 'vendor_credit'],
    [events.warehouseTransfer.onCreated, 'warehouse_transfers'],
  ])(
    '%s rejects when saving its number in the creation transaction fails',
    /** Checks both sides of the counter update use the original transaction. */
    async (event, group) => {
      const trx = { id: Symbol(group) };
      const failure = new Error('Counter update failed');
      settings.get.mockReturnValueOnce('42').mockReturnValueOnce(true);
      settings.save.mockRejectedValueOnce(failure);

      await expect(
        moduleRef
          .get(EventEmitter2)
          .emitAsync(event, { trx, manualJournal: {} }),
      ).rejects.toBe(failure);

      expect(loadSettings).toHaveBeenCalledWith(trx);
      expect(settings.set).toHaveBeenCalledWith(
        { group, key: 'next_number' },
        '43',
      );
      expect(settings.save).toHaveBeenCalledWith(trx);
    },
  );
});
