import { InventoryTransaction } from '../models/InventoryTransaction';
import { InventoryAverageCostMethod } from './InventoryAverageCostMethod';

/** Builds an inventory transaction with the given attributes. */
const makeTransaction = (attrs: Partial<InventoryTransaction>) =>
  ({ itemId: 1, rate: 10, ...attrs }) as InventoryTransaction;

/** Computes the cost of each given inventory transaction. */
const computeCosts = (transactions: Partial<InventoryTransaction>[]) =>
  new InventoryAverageCostMethod()
    .trackingCostTransactions(transactions.map(makeTransaction))
    .map(({ direction, quantity, cost }) => ({ direction, quantity, cost }));

describe('InventoryAverageCostMethod', () => {
  it('adds no value for a zero-quantity receipt', () => {
    expect(computeCosts([{ direction: 'IN', quantity: 0, rate: 11 }])).toEqual([
      { direction: 'IN', quantity: 0, cost: 0 },
    ]);
  });

  it('removes no value for a zero-quantity issue', () => {
    expect(
      computeCosts([
        { direction: 'IN', quantity: 10, rate: 10 },
        { direction: 'OUT', quantity: 0, rate: 50 },
        { direction: 'OUT', quantity: 1, rate: 50 },
      ]),
    ).toEqual([
      { direction: 'IN', quantity: 10, cost: 100 },
      { direction: 'OUT', quantity: 0, cost: 0 },
      { direction: 'OUT', quantity: 1, cost: 10 },
    ]);
  });

  it('costs fractional quantities in both directions', () => {
    expect(
      computeCosts([
        { direction: 'IN', quantity: 2.5, rate: 10 },
        { direction: 'OUT', quantity: 0.5, rate: 50 },
      ]),
    ).toEqual([
      { direction: 'IN', quantity: 2.5, cost: 25 },
      { direction: 'OUT', quantity: 0.5, cost: 5 },
    ]);
  });

  it('keeps a null-quantity landed cost as a value-only receipt', () => {
    expect(
      computeCosts([
        { direction: 'IN', quantity: 10, rate: 10 },
        {
          direction: 'IN',
          quantity: null,
          rate: 20,
          transactionType: 'LandedCost',
        },
        { direction: 'OUT', quantity: 1, rate: 50 },
      ]),
    ).toEqual([
      { direction: 'IN', quantity: 10, cost: 100 },
      { direction: 'IN', quantity: null, cost: 20 },
      { direction: 'OUT', quantity: 1, cost: 12 },
    ]);
  });
});
