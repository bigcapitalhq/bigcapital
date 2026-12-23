import { shopifyRules } from './ShopifyRules';
import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  planOrder,
  previewWindow,
} from '@/modules/SalesChannels/ChannelOrderPreview';
import { ShopifyApi } from './ShopifyApi';
import { ShopifyOrdersClient } from './ShopifyOrders.client';
import { shopifyMoney, shopifyOrderFixture } from './ShopifyOrders.fixture';
import {
  orderIndexQuery,
  orderQuery,
  type ShopifyOrderPage,
} from './ShopifyOrders.graphql';
import { snapshotShopifyOrder } from './ShopifyOrders.snapshot';

const zone = 'America/New_York';
const window = previewWindow(
  { fromDate: '2026-03-15', toDate: '2026-03-15' },
  zone,
);
const session = {
  shop: 'demo.myshopify.com',
  shopId: 'gid://shopify/Shop/777',
  accessToken: 'offline',
};
const orderId = shopifyOrderFixture().order.id;

/** Fakes only GraphQL transport so all response validation and accounting transformations run. */
function reader(...responses: unknown[]) {
  const api = new ShopifyApi(new ConfigService());
  const query = jest
    .spyOn(api, 'query')
    .mockRejectedValue(new Error('Unexpected request'));
  for (const response of responses) query.mockResolvedValueOnce(response);
  const client = new ShopifyOrdersClient(api);
  return { client, query };
}

/** Describes a single cursor page of order identities without any financial details. */
function indexPage(orders: ShopifyOrderPage[], endCursor: string = null) {
  return {
    orders: {
      nodes: orders.map(
        /** Copy only the indexed source keys. */
        ({ order }) => ({ id: order.id, updatedAt: order.updatedAt }),
      ),
      pageInfo: { hasNextPage: !!endCursor, endCursor },
    },
  };
}

/** Checks the same final eligibility logic used by the register and the approval transaction. */
it('reproduces the taxable coupon example without sending customer data to the register', async () => {
  const data = shopifyOrderFixture();
  const detail = {
    ...data,
    order: {
      ...data.order,
      customer: { email: 'private@example.com' },
      note: 'Never keep this',
    },
  };
  const { client, query } = reader(indexPage([data]), detail, detail);
  const [row] = await client.scan(session, window, zone);
  expect(query).toHaveBeenCalledWith(session, orderIndexQuery, {
    search: expect.stringContaining("updated_at:>='2026-03-15T04:00:00.000Z'"),
    after: null,
  });
  expect(orderQuery).not.toMatch(
    /\b(customer|receiptJson|email|phone|note|billingAddress|shippingAddress)\b/,
  );
  expect(JSON.stringify(row)).not.toMatch(
    /private@example.com|Never keep this/,
  );
  expect(row).toMatchObject({
    orderId,
    number: '#1001',
    date: '2026-03-15',
    outsideWindow: false,
    total: 110,
    tax: 10,
    refundTotal: 0,
    transactionId: 'gid://shopify/OrderTransaction/9007199254740995',
    method: 'shopify_payments',
    issues: [],
  });
  const rateId = row.lines[0].rateId;
  expect(rateId).toMatch(/^s[a-f0-9]{32}$/);
  expect(row.taxLabels[rateId]).toContain('VAT (10%)');
  expect(row.taxRates).toEqual({ [rateId]: 10 });
  expect(row.lines[1].rateId).toBe(rateId);
  const { issues, sale } = planOrder(
    row,
    {
      rules: shopifyRules,
      timezone: zone,
      currency: 'USD',
      mappingIssues: [],
      rates: new Map([[5, 10]]),
      mappings: {
        version: 1,
        customerId: 1,
        salesAccountId: 2,
        shippingAccountId: 3,
        feeAccountId: 2,
        gateways: [{ method: 'shopify_payments', clearingAccountId: 4 }],
        taxes: [{ rateId, taxRateId: 5 }],
        confirmNonInventory: true,
      },
    },
    'Shopify 4 #9007199254740993',
  );
  expect(issues).toEqual([]);
  expect(sale.lines).toMatchObject([
    { amount: 90, quantity: 2, tax: 9, taxRateId: 5, incomeAccountId: 2 },
    { amount: 10, quantity: 1, tax: 1, taxRateId: 5, incomeAccountId: 3 },
  ]);
  expect((await client.read(session, orderId, zone)).sourceHash).toEqual(
    row.sourceHash,
  );
});

/** A Shopify price with included tax already excludes product tax in the net price field. */
it('removes included shipping tax exactly once and checks both discount allocations', () => {
  const input = shopifyOrderFixture();
  const { order } = input;
  order.taxesIncluded = true;
  order.lineItems.nodes[0].originalTotalSet = shopifyMoney('109');
  order.shippingLines.nodes[0].originalPriceSet = shopifyMoney('14');
  order.shippingLines.nodes[0].discountedPriceSet = shopifyMoney('11');
  order.shippingLines.nodes[0].discountAllocations = [
    { allocatedAmountSet: shopifyMoney('3') },
  ];
  order.currentTotalDiscountsSet = shopifyMoney('13');
  order.currentShippingPriceSet = shopifyMoney('11');
  const row = snapshotShopifyOrder(input, zone);
  expect(row.issues).toEqual([]);
  expect(row.lines).toMatchObject([
    { amount: 90, tax: 9 },
    { amount: 10, tax: 1 },
  ]);
  order.shippingLines.nodes[0].originalPriceSet = shopifyMoney('14.01');
  expect(snapshotShopifyOrder(input, zone).issues).toContainEqual(
    expect.stringMatching(/discount allocations/),
  );
});

/** A successful authorization may accompany exactly one matching full capture. */
it('uses the capture identity and ignores transaction ordering and incidental updates', () => {
  const input = shopifyOrderFixture();
  const { order } = input;
  const capture = order.transactions[0];
  const parent = {
    ...capture,
    kind: 'AUTHORIZATION',
    id: 'gid://shopify/OrderTransaction/1',
  };
  capture.kind = 'CAPTURE';
  capture.parentTransaction = { id: parent.id };
  order.transactions.push(parent);
  order.transactionsCount.count = 2;
  const first = snapshotShopifyOrder(input, zone);
  expect(first.issues).toEqual([]);
  expect(first.transactionId).toBe(capture.id);
  order.updatedAt = '2026-03-20T10:00:00Z';
  order.transactions.reverse();
  expect(snapshotShopifyOrder(input, zone)).toEqual(first);
  capture.parentTransaction.id = 'gid://shopify/OrderTransaction/2';
  const changed = snapshotShopifyOrder(input, zone);
  expect(changed.issues).toContainEqual(expect.stringMatching(/conflicting/));
  expect(changed.sourceHash).not.toBe(first.sourceHash);
});

/** Never trust a paid display status alone. */
it.each([
  { kind: 'AUTHORIZATION' },
  { kind: 'CAPTURE' },
  { status: 'PENDING' },
  { status: 'FAILURE' },
  { test: true },
  { manualPaymentGateway: true },
  { processedAt: null },
  { gateway: 'paypal' },
  { gateway: 'gift_card' },
  { amountSet: shopifyMoney('109.99') },
  { settlementCurrency: 'EUR' },
])(
  'blocks unsupported payment evidence %o',
  /** Applies the isolated change to an otherwise eligible payment. */
  (difference) => {
    const input = shopifyOrderFixture();
    Object.assign(input.order.transactions[0], difference);
    expect(snapshotShopifyOrder(input, zone).issues.length).toBeGreaterThan(0);
  },
);

/** Holds unsupported source, payment and tax conditions without attempting native corrections. */
it.each([
  { test: true },
  { sourceName: 'pos' },
  { edited: true },
  { cancelledAt: '2026-03-16T01:45:00Z' },
  { returnStatus: 'RETURN_REQUESTED' },
  { disputes: [{ id: 'dispute' }] },
  { estimatedTaxes: true },
  { taxExempt: true },
  { totalTipReceivedSet: shopifyMoney('1') },
  { currentTotalAdditionalFeesSet: shopifyMoney('1') },
  { currentTotalDutiesSet: shopifyMoney('1') },
  { displayFinancialStatus: 'PARTIALLY_PAID' },
  { fullyPaid: false },
  { totalOutstandingSet: shopifyMoney('1') },
  { totalReceivedSet: shopifyMoney('109') },
  { paymentGatewayNames: ['shopify_payments', 'gift_card'] },
  { presentmentCurrencyCode: 'CAD' },
  { currentTotalTaxSet: shopifyMoney('10.01') },
  { currentTotalDiscountsSet: shopifyMoney('10.01') },
  { currentShippingPriceSet: shopifyMoney('10.01') },
  { currentTotalPriceSet: shopifyMoney('110.01') },
  { originalTotalPriceSet: shopifyMoney('110.01') },
  { totalRefundedSet: shopifyMoney('49.50') },
])(
  'blocks unsupported order evidence %o',
  /** Checks each distinct condition independently of the shared order planner. */
  (difference) => {
    const input = shopifyOrderFixture();
    Object.assign(input.order, difference);
    expect(snapshotShopifyOrder(input, zone).issues.length).toBeGreaterThan(0);
  },
);

/** Neither split tenders nor two captures are a single verified collection. */
it('does not select a payment when more than one capture succeeds', () => {
  const input = shopifyOrderFixture();
  const sale = input.order.transactions[0];
  input.order.transactions.push({
    ...sale,
    id: 'gid://shopify/OrderTransaction/2',
  });
  input.order.transactionsCount.count = 2;
  const result = snapshotShopifyOrder(input, zone);
  expect(result.transactionId).toBe('');
  expect(result.issues).toContainEqual(
    expect.stringMatching(/single successful/),
  );
});

/** Keeps evidence scoped to its shop and refuses unsupported liabilities. */
it('separates tax identities and holds unknown, channel-paid and stacked taxes', () => {
  const input = shopifyOrderFixture();
  const first = snapshotShopifyOrder(input, zone);
  input.shop.id = 'gid://shopify/Shop/778';
  expect(snapshotShopifyOrder(input, zone).lines[0].rateId).not.toBe(
    first.lines[0].rateId,
  );
  const line = input.order.lineItems.nodes[0];
  const tax = line.taxLines[0];
  for (const liability of [true, null]) {
    tax.channelLiable = liability;
    expect(snapshotShopifyOrder(input, zone).issues).toContainEqual(
      expect.stringMatching(/merchant-remitted/),
    );
  }
  tax.channelLiable = false;
  line.taxLines.push({ ...tax, priceSet: shopifyMoney('0') });
  expect(snapshotShopifyOrder(input, zone).issues).toContainEqual(
    expect.stringMatching(/Multiple taxes/),
  );
  line.taxLines.pop();
  line.isGiftCard = true;
  expect(snapshotShopifyOrder(input, zone).issues).toContainEqual(
    expect.stringMatching(/Gift card/),
  );
});

/** A fractional unit smaller than the currency precision must never disappear into a JS number. */
it('checks original decimal strings and both currency representations before conversion', () => {
  for (const currency of ['JPY', 'USD', 'LYD']) {
    const input = shopifyOrderFixture(currency);
    expect(snapshotShopifyOrder(input, zone).issues).toEqual([]);
    input.order.totalPriceSet = shopifyMoney(
      '110.000000000000000001',
      currency,
    );
    expect(snapshotShopifyOrder(input, zone).issues).toContainEqual(
      expect.stringMatching(/precision/),
    );
  }
  const input = shopifyOrderFixture();
  input.order.totalPriceSet.presentmentMoney.amount = '100';
  expect(snapshotShopifyOrder(input, zone).issues).toContainEqual(
    expect.stringMatching(/presentment/),
  );
});

/** A review interval depends on payment and refund dates even when later edits move updatedAt. */
it('discovers a later-modified sale and a refund against an old order across multiple index pages', async () => {
  const first = shopifyOrderFixture();
  first.order.updatedAt = '2026-03-20T01:00:00Z';
  first.order.createdAt = '2026-03-14T01:00:00Z';
  const second = shopifyOrderFixture();
  second.order.id = 'gid://shopify/Order/2';
  second.order.createdAt = '2026-01-14T01:00:00Z';
  second.order.transactions[0].processedAt = second.order.createdAt;
  second.order.updatedAt = first.order.updatedAt;
  second.order.refunds = [
    { id: 'gid://shopify/Refund/1', processedAt: '2026-03-15T04:00:00Z' },
  ];
  const third = shopifyOrderFixture();
  third.order.id = 'gid://shopify/Order/3';
  third.order.updatedAt = first.order.updatedAt;
  third.order.createdAt = '2026-03-16T04:00:00Z';
  third.order.transactions[0].processedAt = third.order.createdAt;
  const { client, query } = reader(
    indexPage([first], 'cursor'),
    indexPage([second, third]),
    first,
    second,
    third,
  );
  const rows = await client.scan(session, window, zone);
  expect(query.mock.calls[1][2]).toMatchObject({ after: 'cursor' });
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ orderId, outsideWindow: false, issues: [] });
  expect(rows[1]).toMatchObject({
    orderId: second.order.id,
    outsideWindow: true,
    refundTotal: 0,
  });
  expect(rows[1].issues).toContainEqual(
    expect.stringMatching(/Refund detected/),
  );
});

/** A continuation reads only the unfinished connection and combines its lines with the first page. */
it('hydrates nested connections, restarting after a mid-read edit', async () => {
  const before = shopifyOrderFixture();
  before.order.updatedAt = '2026-03-14T04:00:00Z';
  before.order.lineItems.pageInfo = { hasNextPage: true, endCursor: 'stale' };
  const first = shopifyOrderFixture();
  const next = shopifyOrderFixture();
  first.order.lineItems.pageInfo = {
    hasNextPage: true,
    endCursor: 'merchandise',
  };
  first.order.shippingLines.pageInfo = {
    hasNextPage: true,
    endCursor: 'shipping',
  };
  first.order.lineItems.nodes = [];
  first.order.shippingLines.nodes = [];
  const gift = {
    ...next.order.lineItems.nodes[0],
    id: 'free-item',
    originalTotalSet: shopifyMoney('0'),
    priceAfterAllDiscountsBeforeTaxesSet: shopifyMoney('0'),
    taxLines: [],
    discountAllocations: [],
  };
  first.order.lineItems.nodes.push(gift);
  const free = {
    ...next.order.shippingLines.nodes[0],
    id: 'free-shipping',
    originalPriceSet: shopifyMoney('0'),
    discountedPriceSet: shopifyMoney('0'),
    taxLines: [],
  };
  first.order.shippingLines.nodes.push(free);
  const { client, query } = reader(before, next, first, next);
  const row = await client.read(session, orderId, zone);
  expect(query.mock.calls[2][2]).toMatchObject({
    itemsAfter: null,
    shippingAfter: null,
  });
  expect(query.mock.calls[3][2]).toMatchObject({
    itemsAfter: 'merchandise',
    shippingAfter: 'shipping',
  });
  expect(row.lines).toHaveLength(4);
  expect(row.issues).toEqual([]);
});

/** Incomplete data is never converted into a valid zero-tax or zero-refund sale. */
it('rejects partial, ambiguous and misrouted GraphQL responses', async () => {
  const { order, shop } = shopifyOrderFixture();
  for (const data of [
    { shop, order: null },
    { shop: { ...shop, id: 'gid://shopify/Shop/123' }, order },
    { shop, order: { ...order, id: 'gid://shopify/Order/5' } },
    {
      shop,
      order: { ...order, transactionsCount: { precision: 'EXACT', count: 2 } },
    },
    {
      shop,
      order: {
        ...order,
        transactionsCount: { precision: 'AT_LEAST', count: 1 },
      },
    },
    { shop, order: { ...order, lineItems: undefined } },
    { shop, order: { ...order, shippingLines: undefined } },
    { shop, order: { ...order, totalReceivedSet: null } },
    { shop, order: { ...order, totalPriceSet: shopifyMoney('NaN') } },
    {
      shop,
      order: {
        ...order,
        refunds: Array(50).fill({ id: 'refund', processedAt: order.updatedAt }),
      },
    },
  ]) {
    const { client } = reader(data);
    await expect(client.read(session, orderId, zone)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  }
});

/** Never keep following the same cursor or silently truncate orders at the interactive limit. */
it('rejects duplicate IDs and invalid continuation pages and caps candidate reads at 500', async () => {
  const first = shopifyOrderFixture();
  const second = shopifyOrderFixture();
  second.order.id = 'gid://shopify/Order/2';
  for (const pages of [
    [indexPage([first, first])],
    [indexPage([], 'next')],
    [indexPage([first], 'next'), indexPage([second], 'next')],
  ]) {
    await expect(
      reader(...pages).client.scan(session, window, zone),
    ).rejects.toBeInstanceOf(BadGatewayException);
  }
  const pages = [];
  for (let start = 1; start <= 500; start += 100) {
    const orders = [];
    for (let id = start; id < start + 100; id++)
      orders.push({
        ...first,
        order: { ...first.order, id: 'gid://shopify/Order/' + id },
      });
    pages.push(indexPage(orders, String(start)));
  }
  const { client, query } = reader(...pages);
  await expect(client.scan(session, window, zone)).rejects.toBeInstanceOf(
    BadRequestException,
  );
  expect(query).toHaveBeenCalledTimes(5);
});

/** Keeps a base currency's third decimal in both its tax and applied payment. */
it('preserves an exact three-place amount in the approved totals', () => {
  const input = shopifyOrderFixture('LYD');
  const { order } = input;
  const item = order.lineItems.nodes[0];
  item.originalTotalSet = shopifyMoney('100.010', 'LYD');
  item.priceAfterAllDiscountsBeforeTaxesSet = shopifyMoney('90.010', 'LYD');
  item.taxLines[0].priceSet = shopifyMoney('9.001', 'LYD');
  order.currentTotalTaxSet = shopifyMoney('10.001', 'LYD');
  order.totalPriceSet = shopifyMoney('110.011', 'LYD');
  order.originalTotalPriceSet = order.totalPriceSet;
  order.currentTotalPriceSet = order.totalPriceSet;
  order.totalReceivedSet = order.totalPriceSet;
  order.transactions[0].amountSet = order.totalPriceSet;
  const row = snapshotShopifyOrder(input, zone);
  expect(row).toMatchObject({ total: 110.011, tax: 10.001, issues: [] });
  expect(row.lines[0]).toMatchObject({ amount: 90.01, tax: 9.001 });
});

/** Continues one nested cursor without requesting or duplicating a completed connection. */
it('supports a second shipping page without any repeated product data', async () => {
  const first = shopifyOrderFixture();
  first.order.shippingLines.pageInfo = {
    hasNextPage: true,
    endCursor: 'shipping',
  };
  const next = shopifyOrderFixture();
  delete next.order.lineItems;
  const line = next.order.shippingLines.nodes[0];
  line.id = 'gid://shopify/ShippingLine/3';
  line.originalPriceSet = shopifyMoney('0');
  line.discountedPriceSet = shopifyMoney('0');
  line.taxLines = [];
  const { client, query } = reader(first, next);
  const row = await client.read(session, orderId, zone);
  expect(query.mock.calls[1][2]).toMatchObject({
    items: false,
    shipping: true,
    shippingAfter: 'shipping',
  });
  expect(row.lines).toHaveLength(3);
  expect(row.issues).toEqual([]);
});

/** Refuses malformed calendar selections before sending a Shopify request. */
it('rejects invalid ranges without querying the provider', async () => {
  const { client, query } = reader();
  await expect(
    client.scan(session, window, 'bad-timezone'),
  ).rejects.toBeInstanceOf(BadRequestException);
  await expect(
    client.scan(session, { from: window.to, to: window.from }, zone),
  ).rejects.toBeInstanceOf(BadRequestException);
  await expect(
    client.scan(
      session,
      { ...window, to: new Date('2026-04-30T04:00:00Z') },
      zone,
    ),
  ).rejects.toBeInstanceOf(BadRequestException);
  expect(query).not.toHaveBeenCalled();
});
