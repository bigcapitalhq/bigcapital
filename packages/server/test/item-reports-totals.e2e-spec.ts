import request = require('supertest');
import { faker } from '@faker-js/faker';
import { app } from './init-app-test';
import {
  authHeaders,
  createCustomer,
  createVendor,
  getBaseCurrency,
} from './_utils/gl';

/**
 * Sales by Items and Purchases by Items totals must be the exact decimal sum of
 * the item rows (#1922), so a split selection displays the same total as one
 * item of the same exact amount.
 */

const FROM_DATE = '2019-08-01';
const TO_DATE = '2019-08-31';
// Bills come before the invoices so the sold items are in stock.
const BILL_DATE = '2019-08-05';
const INVOICE_DATE = '2019-08-20';

interface EntryLine {
  itemId: number;
  quantity: number;
  rate: number;
}

interface ItemsReport {
  name: string;
  path: string;
  quantityKey: string;
  amountKey: string;
}

const REPORTS: ItemsReport[] = [
  {
    name: 'sales by items',
    path: '/reports/sales-by-items',
    quantityKey: 'quantity_sold',
    amountKey: 'sold_cost',
  },
  {
    name: 'purchases by items',
    path: '/reports/purchases-by-items',
    quantityKey: 'quantity_purchased',
    amountKey: 'purchase_cost',
  },
];

let customerId: number;
let vendorId: number;

// Attempts to store each document before giving up.
const MAX_POST_ATTEMPTS = 10;
// Pause between attempts so a running background job can finish.
const RETRY_DELAY_MS = 500;

/**
 * Waits for the given number of milliseconds.
 * @param {number} ms - Milliseconds to wait.
 */
const sleep = (ms: number) =>
  new Promise(
    /** Resolves the promise after the delay. */
    (resolve) => setTimeout(resolve, ms),
  );

/**
 * Posts the document built by the given factory and confirms it was stored,
 * posting a fresh one when it was not. While the compute item cost jobs of
 * earlier invoices run in the background, the e2e server occasionally answers
 * a bill 201 without storing it, or fails a write with a deadlock (both
 * unrelated to #1922); either would silently drop a scenario's rows from the
 * reports.
 * @param {string} path - Document endpoint path.
 * @param {() => object} buildBody - Builds a document with unique numbers.
 * @returns {Promise<number>} The stored document id.
 */
const postConfirmed = async (
  path: string,
  buildBody: () => object,
): Promise<number> => {
  for (let attempt = 1; attempt <= MAX_POST_ATTEMPTS; attempt += 1) {
    const created = await request(app.getHttpServer())
      .post(path)
      .set(authHeaders())
      .send(buildBody());

    if (created.status === 201) {
      const id = parseInt(created.body.id, 10);
      const stored = await request(app.getHttpServer())
        .get(`${path}/${id}`)
        .set(authHeaders());

      if (stored.status === 200) return id;
    } else if (created.status !== 500) {
      throw new Error(
        `${path} answered ${created.status}: ${JSON.stringify(created.body)}`,
      );
    }
    await sleep(RETRY_DELAY_MS);
  }
  throw new Error(`${path} was not stored after ${MAX_POST_ATTEMPTS} posts.`);
};

/**
 * Creates a fresh inventory item so the scenario is isolated from other data
 * of the shared test organization.
 * @param {string} label - Scenario label of the item.
 * @returns {Promise<number>} The created item id.
 */
const createInventoryItem = (label: string): Promise<number> =>
  postConfirmed(
    '/items',
    /** Builds the inventory item. */
    () => ({
      name: `Item report totals ${label} ${faker.string.uuid()}`,
      type: 'inventory',
      sellable: true,
      purchasable: true,
      inventoryAccountId: 1007,
      sellAccountId: 1026,
      costAccountId: 1019,
      costPrice: 1,
      sellPrice: 1,
    }),
  );

/**
 * Creates the given number of fresh inventory items, one after another.
 * @param {string} label - Scenario label of the items.
 * @param {number} count - Number of items.
 * @returns {Promise<number[]>} The created item ids.
 */
const createInventoryItems = async (
  label: string,
  count: number,
): Promise<number[]> => {
  const ids: number[] = [];

  for (let index = 1; index <= count; index += 1) {
    ids.push(await createInventoryItem(`${label} ${index}`));
  }
  return ids;
};

/**
 * Maps the given lines to indexed bill or invoice entries.
 * @param {EntryLine[]} lines - Entry lines.
 */
const toEntries = (lines: EntryLine[]) =>
  lines.map(
    /** Adds the entry index to the line. */
    (line, index) => ({ index: index + 1, ...line }),
  );

/**
 * Buys the given lines with an opened bill, then sells the same lines with a
 * delivered invoice, so both reports see the same quantities and amounts.
 * @param {EntryLine[]} lines - Entry lines of both the bill and the invoice.
 */
const buyAndSell = async (lines: EntryLine[]) => {
  await postConfirmed(
    '/bills',
    /** Builds the opened bill of the lines. */
    () => ({
      vendorId,
      billDate: BILL_DATE,
      dueDate: BILL_DATE,
      billNumber: faker.string.alphanumeric(12),
      open: true,
      branchId: 1,
      warehouseId: 1,
      entries: toEntries(lines),
    }),
  );
  await postConfirmed(
    '/sale-invoices',
    /** Builds the delivered invoice of the lines. */
    () => ({
      customerId,
      invoiceDate: INVOICE_DATE,
      dueDate: INVOICE_DATE,
      invoiceNo: faker.string.uuid(),
      delivered: true,
      branchId: 1,
      warehouseId: 1,
      entries: toEntries(lines),
    }),
  );
};

/**
 * Fetches the given report of the test period filtered by the given items.
 * @param {string} path - Report endpoint path.
 * @param {number[]} itemsIds - Items to filter the report by.
 * @param {string} accept - Response format.
 */
const fetchReport = async (
  path: string,
  itemsIds: number[],
  accept = 'application/json',
) => {
  const query = [
    `fromDate=${FROM_DATE}`,
    `toDate=${TO_DATE}`,
    ...itemsIds.map(
      /** Serializes the item id filter. */
      (id, index) => `itemsIds[${index}]=${id}`,
    ),
  ].join('&');

  const res = await request(app.getHttpServer())
    .get(path)
    .set(authHeaders())
    .set('Accept', accept)
    .query(query)
    .expect(200);

  return res.body;
};

/**
 * Fetches the cell values of the table total row of the given report.
 * @param {string} path - Report endpoint path.
 * @param {number[]} itemsIds - Items to filter the report by.
 * @returns {Promise<string[]>}
 */
const fetchTableTotalRow = async (
  path: string,
  itemsIds: number[],
): Promise<string[]> => {
  const body = await fetchReport(path, itemsIds, 'application/json+table');
  const rows = body.table.rows;

  return rows[rows.length - 1].cells.map(
    /** Picks the cell value. */
    (cell) => cell.value,
  );
};

/**
 * Retrieves the raw and formatted values of the given row field, sorted by the
 * raw value since the rows follow the item ids order.
 * @param {Record<string, any>[]} items - Report item rows.
 * @param {string} key - Raw value field key.
 * @returns {[number, string][]}
 */
const rowValues = (
  items: Record<string, any>[],
  key: string,
): [number, string][] =>
  items
    .map(
      /** Picks the raw and formatted row value. */
      (item): [number, string] => [item[key], item[`${key}_formatted`]],
    )
    .sort(
      /** Orders the rows by the raw value. */
      (a, b) => a[0] - b[0],
    );

/** Exact decimal totals of the item reports through the API (#1922). */
describe('Item reports totals (e2e)', () => {
  // Money split: 1 x 0.020 + 1 x 0.175 against a single 1 x 0.195.
  let moneySplitIds: number[];
  let moneySingleIds: number[];
  // Quantity split: 0.020 x 1 + 0.175 x 1 against a single 0.195 x 1.
  let quantitySplitIds: number[];
  let quantitySingleIds: number[];
  // Three rows of 0.005 that display 0.01 each but total 0.015.
  let moneyHalfCentIds: number[];
  let quantityHalfCentIds: number[];
  // Ordinary integer amounts: 5 x 100 + 2 x 50.
  let integerIds: number[];
  // An item without transactions in the period.
  let noTransactionsIds: number[];

  /** Creates the contacts, items and transactions of all scenarios. */
  beforeAll(async () => {
    const currencyCode = await getBaseCurrency();
    customerId = await createCustomer(currencyCode);
    vendorId = await createVendor(currencyCode);

    moneySplitIds = await createInventoryItems('money split', 2);
    moneySingleIds = await createInventoryItems('money single', 1);
    quantitySplitIds = await createInventoryItems('quantity split', 2);
    quantitySingleIds = await createInventoryItems('quantity single', 1);
    moneyHalfCentIds = await createInventoryItems('money half cent', 3);
    quantityHalfCentIds = await createInventoryItems('quantity half cent', 3);
    integerIds = await createInventoryItems('integer', 2);
    noTransactionsIds = await createInventoryItems('no transactions', 1);

    await buyAndSell([
      { itemId: moneySplitIds[0], quantity: 1, rate: 0.02 },
      { itemId: moneySplitIds[1], quantity: 1, rate: 0.175 },
    ]);
    await buyAndSell([{ itemId: moneySingleIds[0], quantity: 1, rate: 0.195 }]);
    await buyAndSell([
      { itemId: quantitySplitIds[0], quantity: 0.02, rate: 1 },
      { itemId: quantitySplitIds[1], quantity: 0.175, rate: 1 },
    ]);
    await buyAndSell([
      { itemId: quantitySingleIds[0], quantity: 0.195, rate: 1 },
    ]);
    await buyAndSell(
      moneyHalfCentIds.map(
        /** Buys and sells each item once at half a cent. */
        (itemId) => ({ itemId, quantity: 1, rate: 0.005 }),
      ),
    );
    await buyAndSell(
      quantityHalfCentIds.map(
        /** Buys and sells half a hundredth of each item at a rate of 1. */
        (itemId) => ({ itemId, quantity: 0.005, rate: 1 }),
      ),
    );
    await buyAndSell([
      { itemId: integerIds[0], quantity: 5, rate: 100 },
      { itemId: integerIds[1], quantity: 2, rate: 50 },
    ]);
  });

  /** Runs the same scenarios on both item reports. */
  describe.each(REPORTS)('$name', ({ path, quantityKey, amountKey }) => {
    const quantityFormattedKey = `${quantityKey}_formatted`;
    const amountFormattedKey = `${amountKey}_formatted`;

    /** The split amount total is exact in the JSON response. */
    it('totals split amounts exactly in JSON', async () => {
      const body = await fetchReport(path, moneySplitIds);

      // The rows are unchanged: 0.02 and 0.175 shown as $0.02 and $0.18.
      expect(rowValues(body.data.items, amountKey)).toEqual([
        [0.02, '$0.02'],
        [0.175, '$0.18'],
      ]);
      expect(body.data.total[amountKey]).toBe(0.195);
      expect(body.data.total[amountFormattedKey]).toBe('$0.20');
      expect(body.data.total[quantityKey]).toBe(2);
      expect(body.data.total[quantityFormattedKey]).toBe('2.00');
    });

    /** A split selection shows the same amount total as one item. */
    it('shows the same amount total for a split and a single item', async () => {
      const split = (await fetchReport(path, moneySplitIds)).data.total;
      const single = (await fetchReport(path, moneySingleIds)).data.total;

      expect(single[amountKey]).toBe(0.195);
      expect(single[amountFormattedKey]).toBe('$0.20');
      expect(split[amountKey]).toBe(single[amountKey]);
      expect(split[amountFormattedKey]).toBe(single[amountFormattedKey]);
    });

    /** The split quantity total is exact in the JSON response. */
    it('totals split quantities exactly in JSON', async () => {
      const body = await fetchReport(path, quantitySplitIds);

      // The rows are unchanged: 0.02 and 0.175 shown as 0.02 and 0.18.
      expect(rowValues(body.data.items, quantityKey)).toEqual([
        [0.02, '0.02'],
        [0.175, '0.18'],
      ]);
      expect(body.data.total[quantityKey]).toBe(0.195);
      expect(body.data.total[quantityFormattedKey]).toBe('0.20');
    });

    /** A split selection shows the same quantity total as one item. */
    it('shows the same quantity total for a split and a single item', async () => {
      const split = (await fetchReport(path, quantitySplitIds)).data.total;
      const single = (await fetchReport(path, quantitySingleIds)).data.total;

      expect(single[quantityKey]).toBe(0.195);
      expect(single[quantityFormattedKey]).toBe('0.20');
      expect(split[quantityKey]).toBe(single[quantityKey]);
      expect(split[quantityFormattedKey]).toBe(single[quantityFormattedKey]);
    });

    /** The table total row shows the exact amount total. */
    it('shows the exact amount total in the table total row', async () => {
      expect(await fetchTableTotalRow(path, moneySplitIds)).toEqual([
        '',
        '2.00',
        '$0.20',
        '',
      ]);
    });

    /** The table total row shows the exact quantity total. */
    it('shows the exact quantity total in the table total row', async () => {
      expect(await fetchTableTotalRow(path, quantitySplitIds)).toEqual([
        '',
        '0.20',
        '$0.20',
        '',
      ]);
    });

    /** Rounding each 0.005 row to $0.01 first would wrongly total $0.03. */
    it('totals unrounded rows, not rows rounded to display precision', async () => {
      const amounts = await fetchReport(path, moneyHalfCentIds);
      const quantities = await fetchReport(path, quantityHalfCentIds);

      expect(
        amounts.data.items.map(
          /** Picks the formatted row amount. */
          (item) => item[amountFormattedKey],
        ),
      ).toEqual(['$0.01', '$0.01', '$0.01']);
      expect(amounts.data.total[amountKey]).toBe(0.015);
      expect(amounts.data.total[amountFormattedKey]).toBe('$0.02');

      expect(quantities.data.total[quantityKey]).toBe(0.015);
      expect(quantities.data.total[quantityFormattedKey]).toBe('0.02');

      expect(await fetchTableTotalRow(path, moneyHalfCentIds)).toEqual([
        '',
        '3.00',
        '$0.02',
        '',
      ]);
      expect(await fetchTableTotalRow(path, quantityHalfCentIds)).toEqual([
        '',
        '0.02',
        '$0.02',
        '',
      ]);
    });

    /** Integer totals are unchanged. */
    it('keeps the totals of ordinary integer amounts', async () => {
      const body = await fetchReport(path, integerIds);

      expect(body.data.total[quantityKey]).toBe(7);
      expect(body.data.total[amountKey]).toBe(600);
      expect(body.data.total[quantityFormattedKey]).toBe('7.00');
      expect(body.data.total[amountFormattedKey]).toBe('$600.00');
      expect(await fetchTableTotalRow(path, integerIds)).toEqual([
        '',
        '7.00',
        '$600.00',
        '',
      ]);
    });

    /** A selection without transactions still totals zero. */
    it('totals zero for items without transactions', async () => {
      const body = await fetchReport(path, noTransactionsIds);

      expect(body.data.total[quantityKey]).toBe(0);
      expect(body.data.total[amountKey]).toBe(0);
      expect(body.data.total[quantityFormattedKey]).toBe('0.00');
      expect(body.data.total[amountFormattedKey]).toBe('$0.00');
    });
  });
});
