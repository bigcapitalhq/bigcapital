import { BatchesBalanceService } from './BatchesBalance.service';
import { BatchStatus } from './types/Batches.types';

describe('BatchesBalanceService', () => {
  const inventoryTransactionModel = jest.fn();
  const where = jest.fn().mockReturnThis();
  const whereIn = jest.fn();
  const warehouseBalanceModel = () => ({
    query: () => ({ where, whereIn, modify: jest.fn().mockReturnThis() }),
  });
  let service: BatchesBalanceService;

  beforeEach(() => {
    service = new BatchesBalanceService(
      inventoryTransactionModel as any,
      warehouseBalanceModel as any,
    );
  });

  describe('attachBalance', () => {
    it('uses the stored quantity on hand and computes the status', async () => {
      const [batch] = await service.attachBalance([
        {
          id: 1,
          quantityOnHand: '7.500',
          expiryDate: null,
        },
      ] as any);

      expect(batch.quantityOnHand).toBe(7.5);
      expect(batch.status).toBe(BatchStatus.Active);
    });

    it('uses only the selected warehouse and treats a missing balance as zero', async () => {
      whereIn.mockResolvedValue([{ batchId: 1, quantityOnHand: '2.500' }]);
      const balances = await service.attachBalance(
        [
          { id: 1, quantityOnHand: 9 },
          { id: 2, quantityOnHand: 5 },
        ],
        7,
      );
      expect(where).toHaveBeenCalledWith('warehouseId', 7);
      expect(balances.map((batch) => batch.quantityOnHand)).toEqual([2.5, 0]);
      expect(balances[1].status).toBe(BatchStatus.Depleted);
    });

    it('marks batches without stock as depleted', async () => {
      const [batch] = await service.attachBalance([
        {
          id: 1,
          quantityOnHand: '0.000',
          expiryDate: null,
        },
      ] as any);

      expect(batch.status).toBe(BatchStatus.Depleted);
    });
  });

  describe('attachTransactionTotals', () => {
    it.each([
      { openingQuantity: 10, quantityIn: 15, quantityOnHand: 13 },
      { openingQuantity: null, quantityIn: 5, quantityOnHand: 3 },
    ])(
      'uses opening stock $openingQuantity and keeps the stored on hand',
      async ({ openingQuantity, quantityIn, quantityOnHand }) => {
        jest.spyOn(service, 'getTransactionsTotals').mockResolvedValue(
          new Map([
            [
              1,
              {
                quantityIn: 5,
                quantityOut: 2,
              },
            ],
          ]),
        );

        const [batch] = await service.attachTransactionTotals([
          {
            id: 1,
            itemId: 1,
            batchNumber: 'B-001',
            quantity: openingQuantity,
            quantityOnHand,
            status: BatchStatus.Active,
          },
        ]);

        expect(batch.quantityIn).toBe(quantityIn);
        expect(batch.quantityOut).toBe(2);
        expect(batch.quantityOnHand).toBe(quantityOnHand);
      },
    );
  });

  describe('getAvailableQuantities', () => {
    it('returns the stored quantities when no transaction is excluded', async () => {
      const quantities = await service.getAvailableQuantities([
        { id: 1, quantityOnHand: '4.250' },
        { id: 2, quantityOnHand: 10 },
      ] as any);

      expect(quantities.get(1)).toBe(4.25);
      expect(quantities.get(2)).toBe(10);
      expect(inventoryTransactionModel).not.toHaveBeenCalled();
    });
  });
});
