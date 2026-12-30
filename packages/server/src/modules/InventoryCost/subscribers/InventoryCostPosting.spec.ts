import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { ImportAls } from '@/modules/Import/ImportALS';
import { PaymentReceivedCostGLEntries } from '@/modules/PaymentReceived/commands/PaymentReceivedCostGLEntries';
import { PaymentReceivedCostGLEntriesSubscriber } from '@/modules/PaymentReceived/subscribers/PaymentReceivedCostGLEntriesSubscriber';
import { SaleInvoiceCostGLEntries } from '@/modules/SaleInvoices/SaleInvoiceCostGLEntries';
import { SaleInvoicesCost } from '@/modules/SaleInvoices/SalesInvoicesCost';
import { InvoiceCostGLEntriesSubscriber } from '@/modules/SaleInvoices/subscribers/InvoiceCostGLEntriesSubscriber';
import { SaleReceiptCostGLEntries } from '@/modules/SaleReceipts/SaleReceiptCostGLEntries';
import { SaleReceiptCostGLEntriesSubscriber } from '@/modules/SaleReceipts/subscribers/SaleReceiptCostGLEntriesSubscriber';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { InventoryComputeCostService } from '../commands/InventoryComputeCost.service';
import { InventoryCostGLStorage } from '../commands/InventoryCostGLStorage.service';
import { InventoryItemsQuantitySyncService } from '../commands/InventoryItemsQuantitySync.service';
import { InventoryCostSubscriber } from './InventoryCost.subscriber';
import { InventoryCostGLBeforeWriteSubscriber } from './InventoryCostGLBeforeWriteSubscriber';

/** Exercises the job event and the nested journal replacement transaction together. */
describe('Inventory cost posting', () => {
  let moduleRef: TestingModule;
  const trx = { commit: jest.fn(), rollback: jest.fn() };
  const reverse = jest.fn();
  const invoices = jest.fn();
  const receipts = jest.fn();
  const payments = jest.fn();
  const completed = jest.fn();

  /** Registers real subscribers with controllable storage and a recording transaction. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        InventoryCostSubscriber,
        InventoryCostGLBeforeWriteSubscriber,
        InvoiceCostGLEntriesSubscriber,
        SaleReceiptCostGLEntriesSubscriber,
        PaymentReceivedCostGLEntriesSubscriber,
        SaleInvoicesCost,
        UnitOfWork,
        {
          provide: TENANCY_DB_CONNECTION,
          useValue: jest
            .fn()
            .mockReturnValue({ transaction: jest.fn().mockResolvedValue(trx) }),
        },
        { provide: ImportAls, useValue: {} },
        { provide: InventoryItemsQuantitySyncService, useValue: {} },
        {
          provide: InventoryComputeCostService,
          useValue: { markItemsCostComputeRunning: jest.fn() },
        },
        {
          provide: InventoryCostGLStorage,
          useValue: { revertInventoryCostGLEntries: reverse },
        },
        {
          provide: SaleInvoiceCostGLEntries,
          useValue: { writeInventoryCostJournalEntries: invoices },
        },
        {
          provide: SaleReceiptCostGLEntries,
          useValue: { writeInventoryCostJournalEntries: receipts },
        },
        {
          provide: PaymentReceivedCostGLEntries,
          useValue: { writePaymentsCostGLEntries: payments },
        },
      ],
    }).compile();
    await moduleRef.init();
    moduleRef
      .get(EventEmitter2)
      .on(events.inventory.onInventoryCostEntriesWritten, completed);
  });

  beforeEach(jest.clearAllMocks);

  /** Disposes all listeners after the suite. */
  afterAll(async () => {
    await moduleRef.close();
  });

  it.each([
    ['reversal', reverse],
    ['invoice posting', invoices],
    ['receipt posting', receipts],
    ['payment posting', payments],
  ] as const)(
    'rolls back and rejects the job on failed %s',
    /** The processor must see the failure and must never receive a success event. */
    async (step, operation) => {
      const startingDate = new Date('2024-01-01');
      const failure = new Error(step);
      operation.mockRejectedValueOnce(failure);
      await expect(
        moduleRef
          .get(EventEmitter2)
          .emitAsync(events.inventory.onComputeItemCostJobCompleted, {
            startingDate,
          }),
      ).rejects.toBe(failure);
      expect(reverse).toHaveBeenCalledWith(startingDate, trx);
      expect(operation).toHaveBeenCalledWith(startingDate, trx);
      expect(trx.rollback).toHaveBeenCalledWith(failure);
      expect(trx.commit).not.toHaveBeenCalled();
      expect(completed).not.toHaveBeenCalled();
    },
  );
});
