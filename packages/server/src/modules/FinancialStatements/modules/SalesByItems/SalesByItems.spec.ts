import { I18nService } from 'nestjs-i18n';
import { SalesByItemsReport } from './SalesByItems';
import { SalesByItemsTable } from './SalesByItemsTable';
import {
  ISalesByItemsReportQuery,
  ISalesByItemsSheetData,
} from './SalesByItems.types';
import { Item } from '@/modules/Items/models/Item';

const baseQuery: ISalesByItemsReportQuery = {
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

/** Translation stub that echoes the given key. */
const i18n = {
  /** Echoes the translation key. */
  t: (key: string) => key,
} as unknown as I18nService;

/** Aggregated `OUT` inventory transaction of one item, as the service loads it. */
interface ItemTotals {
  itemId: number;
  quantity: number;
  cost: number;
  rate: number;
}

/**
 * Builds the sales by items sheet data of the given in-memory items and
 * per-item aggregated transactions.
 * @param {Partial<Item>[]} items - Report items.
 * @param {ItemTotals[]} transactions - Aggregated transactions per item.
 * @param {Partial<ISalesByItemsReportQuery>} query - Query overrides.
 * @returns {ISalesByItemsSheetData}
 */
const buildReport = (
  items: Partial<Item>[],
  transactions: ItemTotals[],
  query: Partial<ISalesByItemsReportQuery> = {},
): ISalesByItemsSheetData =>
  new SalesByItemsReport(
    { ...baseQuery, ...query },
    items as Item[],
    transactions as any[],
    { baseCurrency: 'USD', dateFormat: 'YYYY MMM DD' },
  ).reportData();

/**
 * Builds the report of one item per given amount, each sold once (quantity 1).
 * @param {number[]} amounts - Sold amount of each item.
 * @returns {ISalesByItemsSheetData}
 */
const reportOfAmounts = (amounts: number[]): ISalesByItemsSheetData =>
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
 * Builds the report of one item per given quantity, each sold at a rate of 1.
 * @param {number[]} quantities - Sold quantity of each item.
 * @returns {ISalesByItemsSheetData}
 */
const reportOfQuantities = (quantities: number[]): ISalesByItemsSheetData =>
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
 * @param {ISalesByItemsSheetData['items']} rows - Report item rows.
 * @returns {number[]}
 */
const rowIds = (rows: ISalesByItemsSheetData['items']): number[] =>
  rows.map(
    /** Picks the row item id. */
    (row) => row.id,
  );

/**
 * Retrieves the cell values of the total row of the table built from the
 * given sheet data.
 * @param {ISalesByItemsSheetData} data - Sheet data.
 * @returns {string[]}
 */
const tableTotalRowValues = (data: ISalesByItemsSheetData): string[] => {
  const rows = new SalesByItemsTable(data, i18n).tableData();

  return rows[rows.length - 1].cells.map(
    /** Picks the cell value. */
    (cell) => cell.value,
  );
};

/** Sales by items report computations. */
describe('SalesByItemsReport', () => {
  /** Totals must be the exact decimal sum of the unrounded item rows. */
  describe('exact decimal totals (#1922)', () => {
    /** 0.02 + 0.175 is 0.19499999999999998 with float addition. */
    it('sums the sold amounts of the items exactly', () => {
      const { total } = reportOfAmounts([0.02, 0.175]);

      expect(total.soldCost).toBe(0.195);
      expect(total.soldCostFormatted).toBe('$0.20');
    });

    /** A split selection displays the same total as one item. */
    it('displays the same amount total for a split and a single item', () => {
      const split = reportOfAmounts([0.02, 0.175]).total;
      const single = reportOfAmounts([0.195]).total;

      expect(single.soldCost).toBe(0.195);
      expect(single.soldCostFormatted).toBe('$0.20');
      expect(split.soldCost).toBe(single.soldCost);
      expect(split.soldCostFormatted).toBe(single.soldCostFormatted);
    });

    /** Quantity totals must be summed exactly too. */
    it('sums the sold quantities of the items exactly', () => {
      const { total } = reportOfQuantities([0.02, 0.175]);

      expect(total.quantitySold).toBe(0.195);
      expect(total.quantitySoldFormatted).toBe('0.20');
    });

    /** A split selection displays the same quantity total as one item. */
    it('displays the same quantity total for a split and a single item', () => {
      const split = reportOfQuantities([0.02, 0.175]).total;
      const single = reportOfQuantities([0.195]).total;

      expect(single.quantitySold).toBe(0.195);
      expect(single.quantitySoldFormatted).toBe('0.20');
      expect(split.quantitySold).toBe(single.quantitySold);
      expect(split.quantitySoldFormatted).toBe(single.quantitySoldFormatted);
    });

    /** Ten rows of 0.1 add up to 0.9999999999999999 with float addition. */
    it('sums many fractional rows exactly', () => {
      const tenths = Array(10).fill(0.1);

      expect(reportOfAmounts(tenths).total.soldCost).toBe(1);
      expect(reportOfQuantities(tenths).total.quantitySold).toBe(1);
      expect(reportOfQuantities([0.1, 0.2]).total.quantitySold).toBe(0.3);
    });

    /** Costs are quantity x rate of two 3-decimal columns, so 6 decimals. */
    it('sums six-decimal amounts exactly', () => {
      // 0.125 x 0.333 = 0.041625 and 0.375 x 0.001 = 0.000375.
      expect(reportOfAmounts([0.041625, 0.000375, 0.1]).total.soldCost).toBe(
        0.142,
      );
      expect(
        reportOfAmounts([1.000001, 2.000002, 0.000004]).total.soldCost,
      ).toBe(3.000007);
    });

    /** Each 0.005 row displays 0.01, but the exact total is 0.015. */
    it('sums unrounded rows rather than rows rounded to display precision', () => {
      const amounts = reportOfAmounts([0.005, 0.005, 0.005]);
      const quantities = reportOfQuantities([0.005, 0.005, 0.005]);

      expect(
        amounts.items.map(
          /** Picks the formatted row amount. */
          (item) => item.soldCostFormatted,
        ),
      ).toEqual(['$0.01', '$0.01', '$0.01']);
      expect(amounts.total.soldCost).toBe(0.015);
      expect(amounts.total.soldCostFormatted).toBe('$0.02');

      expect(quantities.total.quantitySold).toBe(0.015);
      expect(quantities.total.quantitySoldFormatted).toBe('0.02');
    });

    /** Only the formatted values are rounded to the display precision. */
    it('does not round the raw totals to the display precision', () => {
      const amounts = reportOfAmounts([0.02, 0.175]).total;
      const quantities = reportOfQuantities([0.02, 0.175]).total;

      expect(amounts.soldCost).not.toBe(0.2);
      expect(amounts.soldCost).toBe(0.195);
      expect(quantities.quantitySold).not.toBe(0.2);
      expect(quantities.quantitySold).toBe(0.195);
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
  describe('unchanged behaviour', () => {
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
          quantitySold: 1,
          soldCost: 0.02,
          averageSellPrice: 0.02,
          quantitySoldFormatted: '1.00',
          soldCostFormatted: '$0.02',
          averageSellPriceFormatted: '$0.02',
          currencyCode: 'USD',
        }),
        expect.objectContaining({
          id: 2,
          quantitySold: 1,
          soldCost: 0.175,
          averageSellPrice: 0.175,
          quantitySoldFormatted: '1.00',
          soldCostFormatted: '$0.18',
          averageSellPriceFormatted: '$0.18',
          currencyCode: 'USD',
        }),
      ]);
    });

    /** Quantity rows keep their raw and formatted values. */
    it('keeps the item rows values of fractional quantities', () => {
      const { items: rows } = reportOfQuantities([0.175]);

      expect(rows[0]).toEqual(
        expect.objectContaining({
          quantitySold: 0.175,
          soldCost: 0.175,
          averageSellPrice: 1,
          quantitySoldFormatted: '0.18',
          soldCostFormatted: '$0.18',
          averageSellPriceFormatted: '$1.00',
        }),
      );
    });

    /** Integer totals are computed as before. */
    it('computes the total of integer amounts', () => {
      const { total } = buildReport(items, transactions);

      expect(total).toEqual({
        quantitySold: 7,
        soldCost: 600,
        quantitySoldFormatted: '7.00',
        soldCostFormatted: '$600.00',
        currencyCode: 'USD',
      });
    });

    /** Averages of integer rows are computed as before. */
    it('aggregates quantity, sold amount and average price per item', () => {
      const { items: rows } = buildReport(items, transactions);

      expect(rowIds(rows)).toEqual([1, 2]);
      expect(rows[0].averageSellPrice).toBe(100);
      expect(rows[1].averageSellPrice).toBe(50);
    });

    /** No item rows yields zero totals. */
    it('yields zero totals for an empty selection', () => {
      const { items: rows, total } = buildReport([], []);

      expect(rows).toEqual([]);
      expect(total).toEqual({
        quantitySold: 0,
        soldCost: 0,
        quantitySoldFormatted: '0.00',
        soldCostFormatted: '$0.00',
        currencyCode: 'USD',
      });
      expect(
        new SalesByItemsTable({ items: rows, total }, i18n).tableData(),
      ).toEqual([]);
    });

    /** Items without transactions are filtered out and yield zero totals. */
    it('yields zero totals when no selected item has transactions', () => {
      const { items: rows, total } = buildReport([items[2]], transactions, {
        itemsIds: [3],
      });

      expect(rows).toEqual([]);
      expect(total.quantitySold).toBe(0);
      expect(total.soldCost).toBe(0);
      expect(total.quantitySoldFormatted).toBe('0.00');
      expect(total.soldCostFormatted).toBe('$0.00');
    });

    /** `noneTransactions: false` keeps items without transactions. */
    it('keeps items without transactions when noneTransactions is off', () => {
      const { items: rows, total } = buildReport(items, transactions, {
        noneTransactions: false,
      });

      expect(rowIds(rows)).toEqual([1, 2, 3]);
      expect(rows[2].quantitySold).toBe(0);
      expect(rows[2].soldCost).toBe(0);
      expect(total.quantitySold).toBe(7);
      expect(total.soldCost).toBe(600);
    });

    /** `onlyActive` drops items with zero quantity and amount. */
    it('drops inactive items when onlyActive is on', () => {
      const { items: rows, total } = buildReport(
        items,
        [...transactions, { itemId: 3, rate: 0, quantity: 0, cost: 0 }],
        { noneTransactions: false, onlyActive: true },
      );

      expect(rowIds(rows)).toEqual([1, 2]);
      expect(total.quantitySold).toBe(7);
      expect(total.soldCost).toBe(600);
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
});
