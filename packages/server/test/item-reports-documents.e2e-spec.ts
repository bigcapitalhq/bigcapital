import request = require('supertest');
import { faker } from '@faker-js/faker';
import { app } from './init-app-test';
import {
  authHeaders,
  cancelTransactionsLock,
  createCustomer,
  createVendor,
  getBaseCurrency,
} from './_utils/gl';

/**
 * Sales by Items must only report real sales documents (sale invoices and
 * sale receipts) and Purchases by Items must only report real purchase
 * documents (bills). Every other stock movement (warehouse transfers,
 * inventory adjustments, returns) must not contribute to either report, while
 * the stock movements themselves stay intact.
 *
 * Covers GitHub issues #1913 (warehouse transfers), #1914 (stock increases)
 * and #1915 (stock decreases). Every scenario uses a fresh inventory item and
 * filters the reports by that item, because the test organization is shared.
 */

// The report period owned by this spec; documents are dated inside it.
const PERIOD_FROM = '2019-06-01';
const PERIOD_TO = '2019-06-30';
const IN_PERIOD = '2019-06-15';

// Opening stock is bought before the period so it never shows in the reports.
const BEFORE_PERIOD = '2019-05-15';

// The inventory movements read back to prove they are left intact.
const MOVEMENTS_FROM = '2019-01-01';
const MOVEMENTS_TO = '2019-12-31';

// How often a quick inventory adjustment is resubmitted when it was not saved.
const ADJUSTMENT_CREATE_ATTEMPTS = 5;
const ADJUSTMENT_RETRY_DELAY_MS = 500;

type ReportKind = 'sales' | 'purchases';

interface ReportShape {
  path: string;
  quantity: string;
  amount: string;
  average: string;
}

// Wire (snake_case) keys of each report row and total.
const REPORTS: Record<ReportKind, ReportShape> = {
  sales: {
    path: '/reports/sales-by-items',
    quantity: 'quantity_sold',
    amount: 'sold_cost',
    average: 'average_sell_price',
  },
  purchases: {
    path: '/reports/purchases-by-items',
    quantity: 'quantity_purchased',
    amount: 'purchase_cost',
    average: 'average_cost_price',
  },
};

interface ReportData {
  items: Array<Record<string, any>>;
  total: Record<string, any>;
}

interface Contribution {
  quantity: number;
  amount: number;
  average: number;
}

interface DocumentLine {
  itemId: number;
  quantity: number;
  rate: number;
}

let customerId: number;
let vendorId: number;
let fromWarehouseId: number;
let toWarehouseId: number;

/**
 * Converts a report number (which may be null when nothing was summed) to a number.
 */
const toNumber = (value: unknown): number => Number(value ?? 0);

/**
 * Rounds the given number to two decimals so averages compare reliably.
 */
const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Builds the report query string; `itemsIds` must use bracket notation to be parsed as an array.
 */
const buildReportQuery = (itemsIds: number[] = []): string =>
  [
    `fromDate=${PERIOD_FROM}`,
    `toDate=${PERIOD_TO}`,
    ...itemsIds.map(
      /** Encodes one item id in bracket notation. */
      (id, index) => `itemsIds[${index}]=${id}`,
    ),
  ].join('&');

/**
 * Fetches the given report for the spec period, optionally narrowed to the given items.
 */
const fetchReport = async (
  kind: ReportKind,
  itemsIds: number[] = [],
): Promise<ReportData> => {
  const res = await request(app.getHttpServer())
    .get(REPORTS[kind].path)
    .set(authHeaders())
    .query(buildReportQuery(itemsIds))
    .expect(200);

  return res.body.data;
};

/**
 * Finds the report row of the given item, if any.
 */
const findRow = (data: ReportData, itemId: number) =>
  data.items.find(
    /** Matches the report row of the given item. */
    (row) => row.id === itemId,
  );

/**
 * Asserts the item contributes exactly the given quantity, amount and average, in its row and in the report total.
 */
const expectContribution = async (
  kind: ReportKind,
  itemId: number,
  expected: Contribution,
) => {
  const shape = REPORTS[kind];
  const data = await fetchReport(kind, [itemId]);
  const row = findRow(data, itemId);

  expect({
    rows: data.items.map(
      /** Picks the item id of the report row. */
      (item) => item.id,
    ),
    row: row && {
      quantity: toNumber(row[shape.quantity]),
      amount: toNumber(row[shape.amount]),
      average: round2(toNumber(row[shape.average])),
    },
    total: {
      quantity: toNumber(data.total[shape.quantity]),
      amount: toNumber(data.total[shape.amount]),
    },
  }).toEqual({
    rows: [itemId],
    row: expected,
    total: { quantity: expected.quantity, amount: expected.amount },
  });
};

/**
 * Asserts the item contributes nothing to the report: no row in the default query, and zero quantity, amount and total when filtered by the item.
 */
const expectNoContribution = async (kind: ReportKind, itemId: number) => {
  const shape = REPORTS[kind];
  const defaultData = await fetchReport(kind);
  const filteredData = await fetchReport(kind, [itemId]);
  const row = findRow(filteredData, itemId);

  expect({
    listedInDefaultQuery: Boolean(findRow(defaultData, itemId)),
    row: {
      quantity: toNumber(row?.[shape.quantity]),
      amount: toNumber(row?.[shape.amount]),
    },
    total: {
      quantity: toNumber(filteredData.total[shape.quantity]),
      amount: toNumber(filteredData.total[shape.amount]),
    },
  }).toEqual({
    listedInDefaultQuery: false,
    row: { quantity: 0, amount: 0 },
    total: { quantity: 0, amount: 0 },
  });
};

/**
 * Retrieves the item's stock movements as lower-cased `direction quantity type` strings from the inventory item details report.
 */
const fetchMovements = async (itemId: number): Promise<string[]> => {
  const res = await request(app.getHttpServer())
    .get('/reports/inventory-item-details')
    .set(authHeaders())
    .query(
      `fromDate=${MOVEMENTS_FROM}&toDate=${MOVEMENTS_TO}&itemsIds[0]=${itemId}`,
    )
    .expect(200);
  const itemNode = res.body.data.find(
    /** Matches the report node of the given item. */
    (node) => node.id === itemId,
  );

  return (itemNode?.children || [])
    .filter(
      /** Keeps only the transaction nodes of the item. */
      (node) => node.node_type === 'transaction',
    )
    .map(
      /** Formats the movement as a lower-cased `direction quantity type` string. */
      (node) =>
        `${node.direction} ${toNumber(node.quantity?.number)} ${node.transaction_type}`.toLowerCase(),
    );
};

/**
 * Asserts the item's stock movements include all the given movements.
 */
const expectMovements = async (itemId: number, movements: string[]) => {
  expect(await fetchMovements(itemId)).toEqual(
    expect.arrayContaining(movements),
  );
};

/**
 * Creates a new inventory item so every scenario is isolated.
 */
const createInventoryItem = async (): Promise<number> => {
  const res = await request(app.getHttpServer())
    .post('/items')
    .set(authHeaders())
    .send({
      name: `Item reports ${faker.string.uuid()}`,
      type: 'inventory',
      sellable: true,
      purchasable: true,
      inventoryAccountId: 1007,
      sellAccountId: 1026,
      costAccountId: 1019,
      costPrice: 10,
      sellPrice: 50,
    })
    .expect(201);

  return parseInt(res.body.id, 10);
};

/**
 * Creates a warehouse with a unique code.
 */
const createWarehouse = async (): Promise<number> => {
  const res = await request(app.getHttpServer())
    .post('/warehouses')
    .set(authHeaders())
    .send({
      name: `Item reports ${faker.string.uuid()}`,
      code: faker.string.alphanumeric(5).toUpperCase(),
    })
    .expect(201);

  return res.body.id;
};

/**
 * Posts the given document body and returns the id of the created document.
 */
const postDocument = async (
  path: string,
  body: Record<string, any>,
): Promise<number> => {
  const res = await request(app.getHttpServer())
    .post(path)
    .set(authHeaders())
    .send(body)
    .expect(201);

  return res.body.id;
};

/**
 * Waits the given number of milliseconds.
 */
const sleep = (ms: number) =>
  new Promise<void>(
    /** Resolves the promise once the delay has passed. */
    (resolve) => setTimeout(resolve, ms),
  );

/**
 * Creates an open bill for the given line on the given date.
 */
const createBill = (line: DocumentLine, billDate: string = IN_PERIOD) =>
  postDocument('/bills', {
    vendorId,
    billDate,
    dueDate: billDate,
    billNumber: faker.string.alphanumeric(12),
    open: true,
    branchId: 1,
    warehouseId: 1,
    entries: [{ index: 1, ...line }],
  });

/**
 * Buys the given quantity at $10 before the report period, so later stock decreases are covered.
 */
const stockUp = (itemId: number, quantity: number) =>
  createBill({ itemId, quantity, rate: 10 }, BEFORE_PERIOD);

/**
 * Creates a delivered sale invoice (no discount, no tax) for the given line.
 */
const createSaleInvoice = (line: DocumentLine) =>
  postDocument('/sale-invoices', {
    customerId,
    invoiceDate: IN_PERIOD,
    dueDate: IN_PERIOD,
    invoiceNo: faker.string.uuid(),
    delivered: true,
    branchId: 1,
    warehouseId: 1,
    entries: [{ index: 1, ...line }],
  });

/**
 * Creates a closed sale receipt (no discount, no tax) for the given line.
 */
const createSaleReceipt = (line: DocumentLine) =>
  postDocument('/sale-receipts', {
    customerId,
    depositAccountId: 1000,
    receiptDate: IN_PERIOD,
    receiptNumber: faker.string.uuid(),
    closed: true,
    branchId: 1,
    warehouseId: 1,
    entries: [{ index: 1, ...line }],
  });

/**
 * Creates an open customer credit note that returns the given line into stock.
 */
const createCreditNote = (line: DocumentLine) =>
  postDocument('/credit-notes', {
    customerId,
    creditNoteDate: IN_PERIOD,
    creditNoteNumber: faker.string.uuid(),
    open: true,
    branchId: 1,
    warehouseId: 1,
    entries: [{ index: 1, ...line }],
  });

/**
 * Creates an open vendor credit that returns the given line to the supplier.
 */
const createVendorCredit = (line: DocumentLine) =>
  postDocument('/vendor-credits', {
    vendorId,
    exchangeRate: 1,
    vendorCreditNumber: faker.string.uuid(),
    vendorCreditDate: IN_PERIOD,
    open: true,
    branchId: 1,
    warehouseId: 1,
    entries: [{ index: 1, ...line }],
  });

/**
 * Creates a published quick inventory adjustment that increases or decreases the item stock, and reads it back to confirm it was saved.
 */
const createQuickAdjustment = async (adjustment: {
  itemId: number;
  type: 'increment' | 'decrement';
  quantity: number;
  cost?: number;
}): Promise<number> => {
  const body = {
    date: IN_PERIOD,
    adjustmentAccountId: 1001,
    reason: 'Item reports e2e adjustment',
    referenceNo: faker.string.alphanumeric(10),
    publish: true,
    branchId: 1,
    warehouseId: 1,
    ...adjustment,
  };
  // The quick adjustment endpoint sometimes answers 201 although the adjustment was rolled back and not saved (a separate server bug, outside this test's scope), so it is read back and resubmitted.
  for (let attempt = 1; attempt <= ADJUSTMENT_CREATE_ATTEMPTS; attempt++) {
    const adjustmentId = await postDocument(
      '/inventory-adjustments/quick',
      body,
    );
    const saved = await request(app.getHttpServer())
      .get(`/inventory-adjustments/${adjustmentId}`)
      .set(authHeaders());

    if (saved.status === 200) {
      return adjustmentId;
    }
    await sleep(ADJUSTMENT_RETRY_DELAY_MS);
  }
  throw new Error(
    'POST /inventory-adjustments/quick answered 201 but the adjustment was not saved.',
  );
};

/**
 * Creates a warehouse transfer of the given quantity between the spec warehouses.
 */
const createWarehouseTransfer = (transfer: {
  itemId: number;
  quantity: number;
  transferInitiated: boolean;
  transferDelivered: boolean;
}) => {
  const { itemId, quantity, ...flags } = transfer;

  return postDocument('/warehouse-transfers', {
    fromWarehouseId,
    toWarehouseId,
    date: IN_PERIOD,
    transactionNumber: faker.string.alphanumeric(12),
    ...flags,
    entries: [{ index: 1, itemId, quantity }],
  });
};

/**
 * Groups the item report scenarios that share one customer, vendor and pair of warehouses.
 */
describe('Sales and Purchases by Items report only real documents (e2e)', () => {
  /**
   * Unlocks transactions and creates the shared customer, vendor and warehouses.
   */
  beforeAll(async () => {
    await cancelTransactionsLock();

    const baseCurrency = await getBaseCurrency();

    customerId = await createCustomer(baseCurrency);
    vendorId = await createVendor(baseCurrency);
    fromWarehouseId = await createWarehouse();
    toWarehouseId = await createWarehouse();
  });

  /**
   * Checks the report filters that the per-item isolation relies on.
   */
  describe('report query isolation', () => {
    /**
     * Proves the `itemsIds` filter really narrows both reports, so the per-item isolation below is not fake.
     */
    it('narrows both reports to the requested itemsIds', async () => {
      const itemA = await createInventoryItem();
      const itemB = await createInventoryItem();

      for (const itemId of [itemA, itemB]) {
        await stockUp(itemId, 5);
        await createBill({ itemId, quantity: 1, rate: 10 });
        await createSaleInvoice({ itemId, quantity: 1, rate: 50 });
      }

      for (const kind of ['sales', 'purchases'] as ReportKind[]) {
        const defaultIds = (await fetchReport(kind)).items.map(
          /** Picks the item id of the report row. */
          (i) => i.id,
        );
        const filteredIds = (await fetchReport(kind, [itemA])).items.map(
          /** Picks the item id of the report row. */
          (i) => i.id,
        );

        expect(defaultIds).toEqual(expect.arrayContaining([itemA, itemB]));
        expect(filteredIds).toEqual([itemA]);
      }
    });

    /**
     * Proves the default query hides items without transactions, so the "no item row" assertions are meaningful.
     */
    it('hides items without transactions in the period from the default query', async () => {
      const itemId = await createInventoryItem();

      await stockUp(itemId, 5);

      for (const kind of ['sales', 'purchases'] as ReportKind[]) {
        const data = await fetchReport(kind);

        expect(findRow(data, itemId)).toBeUndefined();
      }
    });
  });

  /**
   * Warehouse transfers must appear in neither report.
   */
  describe('warehouse transfers (#1913)', () => {
    /**
     * A completed transfer moves stock but appears in neither report.
     */
    it('does not report a warehouse transfer in either report', async () => {
      const itemId = await createInventoryItem();

      await stockUp(itemId, 5);
      await createWarehouseTransfer({
        itemId,
        quantity: 2,
        transferInitiated: true,
        transferDelivered: true,
      });

      await expectMovements(itemId, [
        'out 2 warehouse transfer',
        'in 2 warehouse transfer',
      ]);
      await expectNoContribution('sales', itemId);
      await expectNoContribution('purchases', itemId);
    });

    /**
     * With a transfer in the same period, only the sale and the bill contribute.
     */
    it('reports only the sale and the bill when a transfer shares the period', async () => {
      const itemId = await createInventoryItem();

      await stockUp(itemId, 5);
      await createBill({ itemId, quantity: 3, rate: 10 });
      await createSaleInvoice({ itemId, quantity: 1, rate: 40 });
      await createWarehouseTransfer({
        itemId,
        quantity: 2,
        transferInitiated: true,
        transferDelivered: true,
      });

      await expectMovements(itemId, [
        'out 2 warehouse transfer',
        'in 2 warehouse transfer',
      ]);
      await expectContribution('sales', itemId, {
        quantity: 1,
        amount: 40,
        average: 40,
      });
      await expectContribution('purchases', itemId, {
        quantity: 3,
        amount: 30,
        average: 10,
      });
    });

    /**
     * A staged transfer contributes nothing once initiated and nothing once delivered later.
     */
    it('does not report a staged transfer when initiated or when delivered', async () => {
      const itemId = await createInventoryItem();

      await stockUp(itemId, 5);
      const transferId = await createWarehouseTransfer({
        itemId,
        quantity: 2,
        transferInitiated: false,
        transferDelivered: false,
      });

      await request(app.getHttpServer())
        .put(`/warehouse-transfers/${transferId}/initiate`)
        .set(authHeaders())
        .expect(200);

      await expectMovements(itemId, ['out 2 warehouse transfer']);
      await expectNoContribution('sales', itemId);
      await expectNoContribution('purchases', itemId);

      await request(app.getHttpServer())
        .put(`/warehouse-transfers/${transferId}/transferred`)
        .set(authHeaders())
        .expect(200);

      await expectMovements(itemId, [
        'out 2 warehouse transfer',
        'in 2 warehouse transfer',
      ]);
      await expectNoContribution('sales', itemId);
      await expectNoContribution('purchases', itemId);
    });
  });

  /**
   * Inventory adjustments that increase stock must not count as purchases.
   */
  describe('stock increases (#1914)', () => {
    /**
     * A published stock increase alone produces no Purchases by Items row.
     */
    it('does not report a stock increase as a purchase', async () => {
      const itemId = await createInventoryItem();

      await createQuickAdjustment({
        itemId,
        type: 'increment',
        quantity: 4,
        cost: 6,
      });

      await expectMovements(itemId, ['in 4 inventory adjustment']);
      await expectNoContribution('purchases', itemId);
      await expectNoContribution('sales', itemId);
    });

    /**
     * A stock increase of 4 units at $6 next to a bill of 2 units at $10 leaves exactly the bill.
     */
    it('reports only the bill when a stock increase shares the period', async () => {
      const itemId = await createInventoryItem();

      await createQuickAdjustment({
        itemId,
        type: 'increment',
        quantity: 4,
        cost: 6,
      });
      await createBill({ itemId, quantity: 2, rate: 10 });

      await expectMovements(itemId, ['in 4 inventory adjustment', 'in 2 bill']);
      await expectContribution('purchases', itemId, {
        quantity: 2,
        amount: 20,
        average: 10,
      });
    });
  });

  /**
   * Inventory adjustments that decrease stock must not count as sales.
   */
  describe('stock decreases (#1915)', () => {
    /**
     * A published stock decrease without a rate alone produces no Sales by Items row.
     */
    it('does not report a stock decrease as a sale', async () => {
      const itemId = await createInventoryItem();

      await stockUp(itemId, 5);
      await createQuickAdjustment({ itemId, type: 'decrement', quantity: 3 });

      await expectMovements(itemId, ['out 3 inventory adjustment']);
      await expectNoContribution('sales', itemId);
      await expectNoContribution('purchases', itemId);
    });

    /**
     * An invoice of 2 units at $50 next to a decrease of 3 units leaves exactly the invoice.
     */
    it('reports only the invoice when a stock decrease shares the period', async () => {
      const itemId = await createInventoryItem();

      await stockUp(itemId, 5);
      await createSaleInvoice({ itemId, quantity: 2, rate: 50 });
      await createQuickAdjustment({ itemId, type: 'decrement', quantity: 3 });

      await expectMovements(itemId, [
        'out 2 sale invoice',
        'out 3 inventory adjustment',
      ]);
      await expectContribution('sales', itemId, {
        quantity: 2,
        amount: 100,
        average: 50,
      });
    });
  });

  /**
   * Returns must never appear on the opposite report.
   */
  describe('returns never land on the wrong report', () => {
    /**
     * A customer credit note returns stock but must not increase Purchases by Items.
     */
    it('does not report a customer credit note as a purchase', async () => {
      const itemId = await createInventoryItem();

      await createBill({ itemId, quantity: 2, rate: 10 });
      await createCreditNote({ itemId, quantity: 1, rate: 50 });

      await expectMovements(itemId, ['in 2 bill', 'in 1 credit note']);
      await expectContribution('purchases', itemId, {
        quantity: 2,
        amount: 20,
        average: 10,
      });
    });

    /**
     * A vendor credit returns priced stock to the supplier but must not increase Sales by Items.
     */
    it('does not report a vendor credit as a sale', async () => {
      const itemId = await createInventoryItem();

      await stockUp(itemId, 5);
      await createSaleInvoice({ itemId, quantity: 2, rate: 50 });
      await createVendorCredit({ itemId, quantity: 1, rate: 10 });

      await expectMovements(itemId, [
        'out 2 sale invoice',
        'out 1 vendor credit',
      ]);
      await expectContribution('sales', itemId, {
        quantity: 2,
        amount: 100,
        average: 50,
      });
    });
  });

  /**
   * Real sales and purchase documents keep reporting their exact figures.
   */
  describe('real documents still report (regression guards)', () => {
    /**
     * A sale invoice reports its quantity, amount and average in Sales by Items only.
     */
    it('reports a sale invoice in Sales by Items only', async () => {
      const itemId = await createInventoryItem();

      await stockUp(itemId, 5);
      await createSaleInvoice({ itemId, quantity: 2, rate: 50 });

      await expectContribution('sales', itemId, {
        quantity: 2,
        amount: 100,
        average: 50,
      });
      await expectNoContribution('purchases', itemId);
    });

    /**
     * A sale receipt reports its quantity, amount and average in Sales by Items only.
     */
    it('reports a sale receipt in Sales by Items only', async () => {
      const itemId = await createInventoryItem();

      await stockUp(itemId, 5);
      await createSaleReceipt({ itemId, quantity: 3, rate: 20 });

      await expectContribution('sales', itemId, {
        quantity: 3,
        amount: 60,
        average: 20,
      });
      await expectNoContribution('purchases', itemId);
    });

    /**
     * A bill reports its quantity, amount and average in Purchases by Items only.
     */
    it('reports a bill in Purchases by Items only', async () => {
      const itemId = await createInventoryItem();

      await createBill({ itemId, quantity: 4, rate: 15 });

      await expectContribution('purchases', itemId, {
        quantity: 4,
        amount: 60,
        average: 15,
      });
      await expectNoContribution('sales', itemId);
    });
  });
});
