import { ServiceError } from '@/modules/Items/ServiceError';
import { IInventoryTransactionFromItemsEntries } from '../types/InventoryCost.types';
import { InventoryTransactionsService } from './InventoryTransactions.service';

/** Creates the service with a mocked storage. */
function createService() {
  const insertGraph = jest.fn((transaction) => Promise.resolve(transaction));
  const service = new InventoryTransactionsService(
    { emitAsync: jest.fn() } as any,
    { assertSufficientStock: jest.fn() } as any,
    (() => ({ query: () => ({ insertGraph }) })) as any,
    jest.fn() as any,
  );
  return { service, insertGraph };
}

/** Builds a transaction that has one entry for each given quantity. */
const makeTransaction = (
  direction: 'IN' | 'OUT',
  quantities: number[],
): IInventoryTransactionFromItemsEntries => ({
  transactionId: 1,
  transactionType: direction === 'IN' ? 'Bill' : 'SaleInvoice',
  exchangeRate: 1,
  date: '2026-01-01',
  createdAt: new Date('2026-01-01'),
  direction,
  entries: quantities.map((quantity, index) => ({
    id: index + 1,
    itemId: 10 + index,
    quantity,
    rate: 11,
  })),
});

describe('InventoryTransactionsService', () => {
  describe('recordInventoryTransactionsFromItemsEntries', () => {
    it.each([
      ['IN', 0],
      ['IN', -1],
      ['OUT', 0],
      ['OUT', -1],
    ] as const)(
      'rejects an %s entry with quantity %d before writing any transaction',
      async (direction, quantity) => {
        const { service, insertGraph } = createService();
        const promise = service.recordInventoryTransactionsFromItemsEntries(
          makeTransaction(direction, [5, quantity]),
        );

        await expect(promise).rejects.toBeInstanceOf(ServiceError);
        await expect(promise).rejects.toMatchObject({
          errorType: 'INVENTORY_ITEM_QUANTITY_NOT_POSITIVE',
          payload: { items: [{ itemId: 11, quantity }] },
        });
        expect(insertGraph).not.toHaveBeenCalled();
      },
    );

    it.each(['IN', 'OUT'] as const)(
      'records %s entries with whole and fractional quantities',
      async (direction) => {
        const { service, insertGraph } = createService();

        await service.recordInventoryTransactionsFromItemsEntries(
          makeTransaction(direction, [5, 0.25]),
        );
        expect(insertGraph.mock.calls.map(([t]) => t.quantity)).toEqual([
          5, 0.25,
        ]);
      },
    );
  });
});
