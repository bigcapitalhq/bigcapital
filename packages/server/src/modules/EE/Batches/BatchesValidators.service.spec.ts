import { Features } from '@/common/types/Features';
import type { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { BatchesSubscriber } from './BatchesSubscriber';
import { BatchesValidators } from './BatchesValidators.service';
import { BATCHES_ERRORS } from './types/Batches.types';
import type { BatchesBalanceService } from './BatchesBalance.service';

describe('required item batches', () => {
  const itemQuery = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    whereIn: jest.fn().mockResolvedValue([{ id: 1 }]),
  };
  const items = jest.fn(() => ({ query: () => itemQuery }));
  const batches = jest.fn(() => ({
    query: () => ({
      whereIn: (_column: string, ids: number[]) => ({
        orderBy: () =>
          Promise.resolve(
            [5, 6]
              .filter((id) => ids.includes(id))
              .map((id) => ({ id, itemId: 1 })),
          ),
      }),
    }),
  }));
  const accessible = jest.fn().mockResolvedValue(true);
  const validator = new BatchesValidators(batches as any, items as any, null, {
    accessible,
  } as unknown as FeaturesManager);
  const subscriber = new BatchesSubscriber(validator);

  /** Both single and split allocations require batch access on document writes. */
  it('rejects allocations submitted on creation and edit when batch tracking is off', async () => {
    accessible.mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    await expect(
      subscriber.onBillCreating({
        billDTO: { entries: [{ itemId: 1, batchId: 5 }] },
      } as any),
    ).rejects.toMatchObject({
      errorType: BATCHES_ERRORS.BATCH_FEATURE_NOT_ENABLED,
    });
    await expect(
      subscriber.onBillEditing({
        billDTO: {
          entries: [{ itemId: 1, batches: [{ batchId: 6, quantity: 1 }] }],
        },
      } as any),
    ).rejects.toMatchObject({
      errorType: BATCHES_ERRORS.BATCH_FEATURE_NOT_ENABLED,
    });
    expect(accessible).toHaveBeenCalledWith(Features.BATCH_TRACKING);
  });

  it.each([
    ['onBillOpening', 'oldBill'],
    ['onSaleInvoiceDelivering', 'oldSaleInvoice'],
    ['onSaleReceiptClosing', 'oldSaleReceipt'],
    ['onCreditNoteOpening', 'oldCreditNote'],
    ['onVendorCreditOpening', 'oldVendorCredit'],
    ['onWarehouseTransferInitiate', 'oldWarehouseTransfer'],
    ['onWarehouseTransferTransfer', 'oldWarehouseTransfer'],
    ['onInventoryAdjustmentPublishing', 'oldInventoryAdjustment'],
  ] as const)(
    'checks current access to saved batch allocations on %s',
    /**
     * Prevents posting a draft whose allocations were saved before revocation.
     */
    async (action, document) => {
      accessible.mockResolvedValueOnce(false);
      const entries = [{ itemId: 1, batchId: 5 }];
      await expect(
        subscriber[action]({ [document]: { entries } } as any),
      ).rejects.toMatchObject({
        errorType: BATCHES_ERRORS.BATCH_FEATURE_NOT_ENABLED,
      });
      expect(accessible).toHaveBeenLastCalledWith(Features.BATCH_TRACKING);
    },
  );

  /** Split allocations may be stored without a single batch identifier. */
  it('rechecks split allocations before opening a saved bill', async () => {
    const oldBill = {
      entries: [{ itemId: 1, batches: [{ batchId: 5, quantity: 1 }] }],
    };
    accessible.mockResolvedValueOnce(false);
    await expect(
      subscriber.onBillOpening({ oldBill } as any),
    ).rejects.toMatchObject({
      errorType: BATCHES_ERRORS.BATCH_FEATURE_NOT_ENABLED,
    });
    await expect(
      subscriber.onBillOpening({ oldBill } as any),
    ).resolves.toBeUndefined();
  });

  /** Ordinary entries can still be submitted and posted without checking the feature. */
  it('keeps ordinary writes and posting untracked bills available', async () => {
    accessible.mockClear();
    itemQuery.whereIn.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await expect(
      subscriber.onBillCreating({
        billDTO: { entries: [{ itemId: 2, batchId: null, batches: [] }] },
      } as any),
    ).resolves.toBeUndefined();
    await expect(
      subscriber.onBillOpening({
        oldBill: { entries: [{ itemId: 2, batchId: null, batches: [] }] },
      } as any),
    ).resolves.toBeUndefined();
    expect(accessible).not.toHaveBeenCalled();
  });

  /** Feature access never replaces batch ownership validation. */
  it('validates submitted allocations against the item when tracking is on', async () => {
    await expect(
      validator.validateEntriesBatches([{ itemId: 2, batchId: 5 }]),
    ).rejects.toMatchObject({ errorType: BATCHES_ERRORS.BATCH_ITEM_MISMATCH });
  });

  it('reports every unassigned tracked line in document order, including repeated items', async () => {
    await expect(
      validator.validateEntriesBatches([
        {},
        { itemId: 2 },
        { itemId: 1, index: 8, batches: [] },
        { itemId: 1, batchId: 5 },
        { itemId: 1 },
        { itemId: 1, quantity: 1, batches: [{ batchId: 6, quantity: 1 }] },
      ]),
    ).rejects.toMatchObject({
      httpStatus: 400,
      errorType: 'BATCH_ALLOCATIONS_REQUIRED',
      payload: { entryIndexes: [8, 5] },
    });
    expect(itemQuery.where).toHaveBeenCalledWith({
      type: 'inventory',
      inventoryTracking: 'batches',
    });
    expect(itemQuery.whereIn).toHaveBeenCalledWith('id', [2, 1, 1]);
  });

  it('rejects a batch assigned to a line without an item', async () => {
    await expect(
      validator.validateEntriesBatches([{ batchId: 5 }]),
    ).rejects.toMatchObject({ errorType: 'BATCH_ITEM_MISMATCH' });
  });

  it('accepts legacy single-batch and split allocations alongside an untracked line', async () => {
    itemQuery.whereIn.mockResolvedValueOnce([]);
    await expect(
      validator.validateEntriesBatches([
        { itemId: 2 },
        { itemId: 1, quantity: 1, batchId: 5 },
        {
          itemId: 1,
          quantity: 3,
          batches: [
            { batchId: 5, quantity: 1 },
            { batchId: 6, quantity: 2 },
          ],
        },
      ]),
    ).resolves.toBeUndefined();
  });
});

describe('warehouse batch availability', () => {
  const batch = { id: 1, itemId: 10, batchNumber: 'LOT-1' };
  const entry = { itemId: 10, batchId: 1, quantity: 3 };
  const batchModel = jest.fn(() => ({
    query: () => ({
      whereIn: () => ({
        orderBy: () => Promise.resolve([batch]),
      }),
    }),
  }));
  const getAvailableQuantities = jest.fn(
    async (_batches, _exclude, warehouseId) =>
      new Map([[1, warehouseId === 2 ? 4 : 3]]),
  );
  const validators = new BatchesValidators(
    batchModel as any,
    jest.fn(),
    { getAvailableQuantities } as unknown as BatchesBalanceService,
    {
      accessible: jest.fn().mockResolvedValue(true),
    } as unknown as FeaturesManager,
  );

  it('checks each line against its warehouse, including document-level defaults', async () => {
    await validators.validateEntriesBatches(
      [entry, { ...entry, warehouseId: 3 }],
      {
        warehouseId: 2,
        checkAvailability: true,
        referenceType: 'SaleInvoice',
        referenceId: 15,
      },
    );
    const exclude = { transactionType: 'SaleInvoice', transactionId: 15 };
    for (const warehouseId of [2, 3]) {
      expect(getAvailableQuantities).toHaveBeenCalledWith(
        [batch],
        exclude,
        warehouseId,
        undefined,
      );
    }
  });

  it('adds repeated requests within a warehouse before checking for a shortage', async () => {
    await expect(
      validators.validateEntriesBatches([entry, { ...entry, warehouseId: 2 }], {
        warehouseId: 2,
        checkAvailability: true,
      }),
    ).rejects.toMatchObject({
      errorType: BATCHES_ERRORS.BATCH_INSUFFICIENT_QUANTITY,
      payload: { warehouseId: 2, requestedQuantity: 6, availableQuantity: 4 },
    });
  });
});
