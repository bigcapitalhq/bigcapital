import { InventoryDetails } from './InventoryItemDetails';
import { getInventoryItemDetailsDefaultQuery, INodeTypes } from './constant';

const ITEM_ID = 1;

/** Builds an inventory transaction with its computed cost. */
const transaction = (
  id: number,
  date: string,
  direction: 'IN' | 'OUT',
  quantity: number,
  rate: number,
  cost: number,
) => ({
  id,
  itemId: ITEM_ID,
  date,
  direction,
  quantity,
  rate,
  costLotAggregated: { cost },
});

/** Runs the report on one item and returns the rows of each reported item. */
const runReport = (
  transactions: ReturnType<typeof transaction>[],
  opening?: { quantity: number; value: number },
  noneTransactions = false,
) => {
  const repository = {
    items: [{ id: ITEM_ID, name: 'Item', code: 'ITEM' }],
    inventoryTransactionsByItemId: new Map(
      transactions.length ? [[String(ITEM_ID), transactions]] : [],
    ),
    openingBalanceTransactionsByItemId: new Map(
      opening ? [[ITEM_ID, { itemId: ITEM_ID, ...opening }]] : [],
    ),
  };
  const report = new InventoryDetails(
    {
      ...getInventoryItemDetailsDefaultQuery(),
      fromDate: '2026-01-03',
      toDate: '2026-01-04',
      noneTransactions,
    },
    repository as any,
    { t: (key: string) => key } as any,
    { baseCurrency: 'USD', dateFormat: 'YYYY-MM-DD' } as any,
  );
  return report.reportData().map((item) => item.children as any[]);
};

/** Picks the running balances of the transaction rows. */
const runningBalances = (rows: any[]) =>
  rows
    .filter((row) => row.nodeType === INodeTypes.TRANSACTION)
    .map((row) => [row.runningQuantity.number, row.runningValuation.number]);

/** Picks the type, quantity and value of the given balance row. */
const balance = (row: any) => [
  row.nodeType,
  row.quantity.number,
  row.value.number,
];

const purchase = transaction(3, '2026-01-03', 'IN', 4, 20, 80);
const sale = transaction(4, '2026-01-04', 'OUT', 2, 50, 28);

describe('InventoryDetails', () => {
  it('starts the running balances from the opening row', () => {
    const [rows] = runReport([purchase, sale], { quantity: 6, value: 60 });

    expect(balance(rows[0])).toEqual([INodeTypes.OPENING_ENTRY, 6, 60]);
    expect(runningBalances(rows)).toEqual([
      [10, 140],
      [8, 112],
    ]);
    expect(balance(rows[3])).toEqual([INodeTypes.CLOSING_ENTRY, 8, 112]);
  });

  it('starts the running balances from zero without an opening balance', () => {
    const [rows] = runReport([purchase, sale]);

    expect(runningBalances(rows)).toEqual([
      [4, 80],
      [2, 52],
    ]);
    expect(balance(rows[2])).toEqual([INodeTypes.CLOSING_ENTRY, 2, 52]);
  });

  it('ends the running value on the closing value before costs are computed', () => {
    const uncosted = transaction(3, '2026-01-03', 'IN', 4, 20, 0);
    const [rows] = runReport([uncosted], { quantity: 6, value: 60 });

    expect(runningBalances(rows)).toEqual([[10, 140]]);
    expect(balance(rows[2])).toEqual([INodeTypes.CLOSING_ENTRY, 10, 140]);
  });

  it.each([true, false])(
    'closes a period with only an opening balance (noneTransactions: %s)',
    (noneTransactions) => {
      const opening = { quantity: 6, value: 60 };
      const [rows] = runReport([], opening, noneTransactions);

      expect(rows.map(balance)).toEqual([
        [INodeTypes.OPENING_ENTRY, 6, 60],
        [INodeTypes.CLOSING_ENTRY, 6, 60],
      ]);
    },
  );

  it('leaves out an item with no transactions and no opening balance', () => {
    expect(runReport([])).toEqual([]);
  });
});
