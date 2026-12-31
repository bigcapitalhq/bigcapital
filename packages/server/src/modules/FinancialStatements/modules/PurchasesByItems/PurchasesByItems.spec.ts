import { I18nService } from 'nestjs-i18n';
import { PurchasesByItems } from './PurchasesByItems';
import { PurchasesByItemsTable } from './PurchasesByItemsTable';
import {
  IPurchasesByItemsReportQuery,
  IPurchasesByItemsSheetData,
} from './types/PurchasesByItems.types';
import { Item } from '@/modules/Items/models/Item';

const query: IPurchasesByItemsReportQuery = {
  fromDate: '2026-01-01',
  toDate: '2026-08-25',
  itemsIds: [],
  numberFormat: {
    precision: 2,
    divideOn1000: false,
    showZero: false,
    formatMoney: 'always',
    negativeFormat: 'mines',
  },
  noneTransactions: true,
  onlyActive: false,
};

describe('PurchasesByItems', () => {
  const items = [
    { id: 1, name: 'Item A', code: 'A' },
    { id: 2, name: 'Item B', code: 'B' },
    { id: 3, name: 'Item C', code: 'C' },
  ] as Item[];

  const itemsTransactions: any[] = [
    { itemId: 1, rate: 100, quantity: 5, cost: 500 },
    { itemId: 2, rate: 50, quantity: 2, cost: 100 },
  ];

  const report = () =>
    new PurchasesByItems(query, items, itemsTransactions, {
      baseCurrency: 'USD',
      dateFormat: 'YYYY MMM DD',
    }).reportData();

  it('aggregates quantity and purchase cost per item', () => {
    const { items: data } = report();

    const itemA = data.find((item) => item.id === 1);
    expect(itemA.quantityPurchased).toBe(5);
    expect(itemA.purchaseCost).toBe(500);
    expect(itemA.averageCostPrice).toBe(100);
  });

  it('computes average cost price', () => {
    const { items: data } = report();

    const itemB = data.find((item) => item.id === 2);
    expect(itemB.quantityPurchased).toBe(2);
    expect(itemB.purchaseCost).toBe(100);
    expect(itemB.averageCostPrice).toBe(50);
  });

  it('filters out items without transactions', () => {
    const { items: data } = report();

    expect(data.find((item) => item.id === 3)).toBeUndefined();
  });

  it('computes the total section', () => {
    const { total } = report();

    expect(total.quantityPurchased).toBe(7);
    expect(total.purchaseCost).toBe(600);
  });
});

/** Translation stub that echoes the given key. */
const i18n = {
  /** Echoes the translation key. */
  t: (key: string) => key,
} as unknown as I18nService;

/** Aggregated `IN` inventory transaction of one item, as the service loads it. */
interface ItemTotals {
  itemId: number;
  quantity: number;
  cost: number;
  rate: number;
}

/**
 * Builds the purchases by items sheet data of the given in-memory items and
 * per-item aggregated transactions.
 * @param {Partial<Item>[]} items - Report items.
 * @param {ItemTotals[]} transactions - Aggregated transactions per item.
 * @param {Partial<IPurchasesByItemsReportQuery>} overrides - Query overrides.
 * @returns {IPurchasesByItemsSheetData}
 */
const buildReport = (
  items: Partial<Item>[],
  transactions: ItemTotals[],
  overrides: Partial<IPurchasesByItemsReportQuery> = {},
): IPurchasesByItemsSheetData =>
  new PurchasesByItems(
    { ...query, ...overrides },
    items as Item[],
    transactions as any[],
    { baseCurrency: 'USD', dateFormat: 'YYYY MMM DD' },
  ).reportData();

/**
 * Builds the report of one item per given amount, each bought once (quantity 1).
 * @param {number[]} amounts - Purchase amount of each item.
 * @returns {IPurchasesByItemsSheetData}
 */
const reportOfAmounts = (amounts: number[]): IPurchasesByItemsSheetData =>
  buildReport(
    amounts.map(
      /** Maps the amount index to an item. */
      (_, index) => ({ id: index + 1, name: `Item ${index + 1}`, code: '' }),
    ),
    amounts.map(
      /** Maps the amount to an aggregated transaction of quantity 1. */
      (amount, index) => ({
        itemId: index + 1,
        quantity: 1,
        cost: amount,
        rate: amount,
      }),
    ),
  );

/**
 * Builds the report of one item per given quantity, each bought at a rate of 1.
 * @param {number[]} quantities - Purchased quantity of each item.
 * @returns {IPurchasesByItemsSheetData}
 */
const reportOfQuantities = (quantities: number[]): IPurchasesByItemsSheetData =>
  buildReport(
    quantities.map(
      /** Maps the quantity index to an item. */
      (_, index) => ({ id: index + 1, name: `Item ${index + 1}`, code: '' }),
    ),
    quantities.map(
      /** Maps the quantity to an aggregated transaction at a rate of 1. */
      (quantity, index) => ({
        itemId: index + 1,
        quantity,
        cost: quantity,
        rate: 1,
      }),
    ),
  );

/**
 * Retrieves the item ids of the given report rows.
 * @param {IPurchasesByItemsSheetData['items']} rows - Report item rows.
 * @returns {number[]}
 */
const rowIds = (rows: IPurchasesByItemsSheetData['items']): number[] =>
  rows.map(
    /** Picks the row item id. */
    (row) => row.id,
  );

/**
 * Retrieves the cell values of the total row of the table built from the
 * given sheet data.
 * @param {IPurchasesByItemsSheetData} data - Sheet data.
 * @returns {string[]}
 */
const tableTotalRowValues = (data: IPurchasesByItemsSheetData): string[] => {
  const rows = new PurchasesByItemsTable(data, i18n).tableData();

  return rows[rows.length - 1].cells.map(
    /** Picks the cell value. */
    (cell) => cell.value,
  );
};

/** Purchases by items totals must be the exact decimal sum of the rows. */
describe('PurchasesByItems exact decimal totals (#1922)', () => {
  /** 0.02 + 0.175 is 0.19499999999999998 with float addition. */
  it('sums the purchase amounts of the items exactly', () => {
    const { total } = reportOfAmounts([0.02, 0.175]);

    expect(total.purchaseCost).toBe(0.195);
    expect(total.purchaseCostFormatted).toBe('$0.20');
  });

  /** A split selection displays the same total as one item. */
  it('displays the same amount total for a split and a single item', () => {
    const split = reportOfAmounts([0.02, 0.175]).total;
    const single = reportOfAmounts([0.195]).total;

    expect(single.purchaseCost).toBe(0.195);
    expect(single.purchaseCostFormatted).toBe('$0.20');
    expect(split.purchaseCost).toBe(single.purchaseCost);
    expect(split.purchaseCostFormatted).toBe(single.purchaseCostFormatted);
  });

  /** Quantity totals must be summed exactly too. */
  it('sums the purchased quantities of the items exactly', () => {
    const { total } = reportOfQuantities([0.02, 0.175]);

    expect(total.quantityPurchased).toBe(0.195);
    expect(total.quantityPurchasedFormatted).toBe('0.20');
  });

  /** A split selection displays the same quantity total as one item. */
  it('displays the same quantity total for a split and a single item', () => {
    const split = reportOfQuantities([0.02, 0.175]).total;
    const single = reportOfQuantities([0.195]).total;

    expect(single.quantityPurchased).toBe(0.195);
    expect(single.quantityPurchasedFormatted).toBe('0.20');
    expect(split.quantityPurchased).toBe(single.quantityPurchased);
    expect(split.quantityPurchasedFormatted).toBe(
      single.quantityPurchasedFormatted,
    );
  });

  /** Ten rows of 0.1 add up to 0.9999999999999999 with float addition. */
  it('sums many fractional rows exactly', () => {
    const tenths = Array(10).fill(0.1);

    expect(reportOfAmounts(tenths).total.purchaseCost).toBe(1);
    expect(reportOfQuantities(tenths).total.quantityPurchased).toBe(1);
    expect(reportOfQuantities([0.1, 0.2]).total.quantityPurchased).toBe(0.3);
  });

  /** Costs are quantity x rate of two 3-decimal columns, so 6 decimals. */
  it('sums six-decimal amounts exactly', () => {
    // 0.125 x 0.333 = 0.041625 and 0.375 x 0.001 = 0.000375.
    expect(reportOfAmounts([0.041625, 0.000375, 0.1]).total.purchaseCost).toBe(
      0.142,
    );
    expect(
      reportOfAmounts([1.000001, 2.000002, 0.000004]).total.purchaseCost,
    ).toBe(3.000007);
  });

  /** Each 0.005 row displays 0.01, but the exact total is 0.015. */
  it('sums unrounded rows rather than rows rounded to display precision', () => {
    const amounts = reportOfAmounts([0.005, 0.005, 0.005]);
    const quantities = reportOfQuantities([0.005, 0.005, 0.005]);

    expect(
      amounts.items.map(
        /** Picks the formatted row amount. */
        (item) => item.purchaseCostFormatted,
      ),
    ).toEqual(['$0.01', '$0.01', '$0.01']);
    expect(amounts.total.purchaseCost).toBe(0.015);
    expect(amounts.total.purchaseCostFormatted).toBe('$0.02');

    expect(quantities.total.quantityPurchased).toBe(0.015);
    expect(quantities.total.quantityPurchasedFormatted).toBe('0.02');
  });

  /** Only the formatted values are rounded to the display precision. */
  it('does not round the raw totals to the display precision', () => {
    const amounts = reportOfAmounts([0.02, 0.175]).total;
    const quantities = reportOfQuantities([0.02, 0.175]).total;

    expect(amounts.purchaseCost).not.toBe(0.2);
    expect(amounts.purchaseCost).toBe(0.195);
    expect(quantities.quantityPurchased).not.toBe(0.2);
    expect(quantities.quantityPurchased).toBe(0.195);
  });

  /** The table total row reads the corrected formatted amount total. */
  it('shows the exact amount total in the table total row', () => {
    expect(tableTotalRowValues(reportOfAmounts([0.02, 0.175]))).toEqual([
      '',
      '2.00',
      '$0.20',
      '',
    ]);
  });

  /** The table total row reads the corrected formatted quantity total. */
  it('shows the exact quantity total in the table total row', () => {
    expect(tableTotalRowValues(reportOfQuantities([0.02, 0.175]))).toEqual([
      '',
      '0.20',
      '$0.20',
      '',
    ]);
  });
});

/** Behaviour that the totals fix must keep as it is. */
describe('PurchasesByItems unchanged behaviour', () => {
  const items = [
    { id: 1, name: 'Item A', code: 'A' },
    { id: 2, name: 'Item B', code: 'B' },
    { id: 3, name: 'Item C', code: 'C' },
  ];
  const transactions: ItemTotals[] = [
    { itemId: 1, rate: 100, quantity: 5, cost: 500 },
    { itemId: 2, rate: 50, quantity: 2, cost: 100 },
  ];

  /** Item rows keep their raw and formatted values. */
  it('keeps the item rows values', () => {
    const { items: rows } = reportOfAmounts([0.02, 0.175]);

    expect(rows).toEqual([
      expect.objectContaining({
        id: 1,
        quantityPurchased: 1,
        purchaseCost: 0.02,
        averageCostPrice: 0.02,
        quantityPurchasedFormatted: '1.00',
        purchaseCostFormatted: '$0.02',
        averageCostPriceFormatted: '$0.02',
        currencyCode: 'USD',
      }),
      expect.objectContaining({
        id: 2,
        quantityPurchased: 1,
        purchaseCost: 0.175,
        averageCostPrice: 0.175,
        quantityPurchasedFormatted: '1.00',
        purchaseCostFormatted: '$0.18',
        averageCostPriceFormatted: '$0.18',
        currencyCode: 'USD',
      }),
    ]);
  });

  /** Quantity rows keep their raw and formatted values. */
  it('keeps the item rows values of fractional quantities', () => {
    const { items: rows } = reportOfQuantities([0.175]);

    expect(rows[0]).toEqual(
      expect.objectContaining({
        quantityPurchased: 0.175,
        purchaseCost: 0.175,
        averageCostPrice: 1,
        quantityPurchasedFormatted: '0.18',
        purchaseCostFormatted: '$0.18',
        averageCostPriceFormatted: '$1.00',
      }),
    );
  });

  /** Integer totals are computed and formatted as before. */
  it('computes and formats the total of integer amounts', () => {
    const { total } = buildReport(items, transactions);

    expect(total).toEqual({
      quantityPurchased: 7,
      purchaseCost: 600,
      quantityPurchasedFormatted: '7.00',
      purchaseCostFormatted: '$600.00',
      currencyCode: 'USD',
    });
  });

  /** No item rows yields zero totals. */
  it('yields zero totals for an empty selection', () => {
    const { items: rows, total } = buildReport([], []);

    expect(rows).toEqual([]);
    expect(total).toEqual({
      quantityPurchased: 0,
      purchaseCost: 0,
      quantityPurchasedFormatted: '0.00',
      purchaseCostFormatted: '$0.00',
      currencyCode: 'USD',
    });
    expect(
      new PurchasesByItemsTable({ items: rows, total }, i18n).tableData(),
    ).toEqual([]);
  });

  /** Filtering by item ids disables the rows post filter, as today. */
  it('keeps selected items without transactions with zero totals', () => {
    const { items: rows, total } = buildReport([items[2]], transactions, {
      itemsIds: [3],
    });

    expect(rowIds(rows)).toEqual([3]);
    expect(total.quantityPurchased).toBe(0);
    expect(total.purchaseCost).toBe(0);
    expect(total.quantityPurchasedFormatted).toBe('0.00');
    expect(total.purchaseCostFormatted).toBe('$0.00');
  });

  /** `noneTransactions: false` keeps items without transactions. */
  it('keeps items without transactions when noneTransactions is off', () => {
    const { items: rows, total } = buildReport(items, transactions, {
      noneTransactions: false,
    });

    expect(rowIds(rows)).toEqual([1, 2, 3]);
    expect(rows[2].quantityPurchased).toBe(0);
    expect(rows[2].purchaseCost).toBe(0);
    expect(total.quantityPurchased).toBe(7);
    expect(total.purchaseCost).toBe(600);
  });

  /** `onlyActive` drops items with zero quantity and amount. */
  it('drops inactive items when onlyActive is on', () => {
    const { items: rows, total } = buildReport(
      items,
      [...transactions, { itemId: 3, rate: 0, quantity: 0, cost: 0 }],
      { noneTransactions: false, onlyActive: true },
    );

    expect(rowIds(rows)).toEqual([1, 2]);
    expect(total.quantityPurchased).toBe(7);
    expect(total.purchaseCost).toBe(600);
  });

  /** The table total row of integer totals is unchanged. */
  it('keeps the table total row of integer totals', () => {
    expect(tableTotalRowValues(buildReport(items, transactions))).toEqual([
      '',
      '7.00',
      '$600.00',
      '',
    ]);
  });
});
