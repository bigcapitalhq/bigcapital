import { wooCommerceRules } from '../WooCommerceRules';
import { BadRequestException } from '@nestjs/common';
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import { Currencies } from '@/utils/currencies';
import { currencyDecimals } from '@/modules/SalesChannels/ChannelMoney';
import { AuthorizeWooCommerceDto } from '../dtos/WooCommerce.dto';
import {
  ChannelContext,
  type ChannelItem,
  type OrderSnapshot,
  matchesPostedSale,
  orderCustomer,
  planOrder,
  previewWindow,
  trackedSaleHash,
} from '@/modules/SalesChannels/ChannelOrderPreview';
import { snapshotOrder } from './WooOrderPreview';
import type { WooOrder, WooRefund } from '../types/WooCommerce.types';

const range = previewWindow({ fromDate: '2026-03-01', toDate: '2026-03-31' });

/** Customer details are available for matching but never persisted as register data. */
it('keeps customer data out of the register and the financial fingerprint', () => {
  const input = order();
  const billing = {
    first_name: 'Alex',
    last_name: 'Smith',
    email: ' buyer@example.com ',
    phone: '555-1234',
  };
  const snapshot = snapshotOrder({ ...input, billing }, [], 'UTC');
  expect(snapshot[orderCustomer]).toMatchObject({
    details: {
      displayName: 'Alex Smith',
      email: 'buyer@example.com',
      workPhone: '555-1234',
    },
  });
  expect(snapshot[orderCustomer].externalId).toBeUndefined();
  expect(JSON.stringify(snapshot)).not.toMatch(/Alex|buyer@example|555-1234/);
  const untracked = snapshotOrder(input, [], 'UTC');
  expect(snapshot.financialHash).toBe(untracked.financialHash);
  expect(snapshot.sourceHash).toBe(untracked.sourceHash);
  const changed = snapshotOrder(
    { ...input, billing: { ...billing, email: 'other@example.com' } },
    [],
    'UTC',
  );
  expect(changed.guestHash).not.toBe(snapshot.guestHash);
});

/** Guests need a usable email because they all share WooCommerce customer ID zero. */
it('ignores unidentifiable guests and never merges them by name', () => {
  const billing = { first_name: 'Alex', email: 'broken' };
  const snapshot = snapshotOrder({ ...order(), billing }, [], 'UTC');
  expect(snapshot[orderCustomer]).toBeUndefined();
});

const context: ChannelContext = {
  rules: wooCommerceRules,
  timezone: 'America/New_York',
  currency: 'USD',
  mappingIssues: [],
  rates: new Map([[5, 10]]),
  mappings: {
    version: 1,
    customerId: 3,
    salesAccountId: 4,
    shippingAccountId: 7,
    feeAccountId: 8,
    gateways: [{ method: 'woocommerce_payments', clearingAccountId: 2 }],
    taxes: [{ rateId: '11', taxRateId: 5 }],
    confirmNonInventory: true,
  },
};

/**
 * Produces a discounted order near midnight with taxable goods and a buyer surcharge.
 */
function order(): WooOrder {
  return {
    id: 123,
    number: 'STORE-123',
    status: 'processing',
    currency: 'USD',
    customer_id: 0,
    date_paid_gmt: '2026-03-15T01:00:00',
    date_modified_gmt: '2026-03-15T02:00:00',
    date_created_gmt: '2026-03-15T00:00:00',
    date_completed_gmt: null,
    payment_method: 'woocommerce_payments',
    payment_method_title: 'WooPayments',
    transaction_id: 'ch_verified',
    prices_include_tax: true,
    total: '100.00',
    total_tax: '9.00',
    discount_total: '10.00',
    shipping_total: '0.00',
    shipping_tax: '0.00',
    line_items: [
      {
        id: 1,
        name: 'Class',
        product_id: 10,
        variation_id: 0,
        quantity: 2,
        subtotal: '100',
        subtotal_tax: '10',
        total: '90',
        total_tax: '9',
        taxes: [{ id: 11, total: '9' }],
      },
    ],
    shipping_lines: [],
    fee_lines: [
      { id: 2, name: 'Processing', total: '1', total_tax: '0', taxes: [] },
    ],
    tax_lines: [
      {
        id: 3,
        rate_id: 11,
        rate_percent: 10,
        label: 'VAT',
        compound: false,
        tax_total: '9',
        shipping_tax_total: '0',
      },
    ],
    coupon_lines: [{ id: 22, code: 'SAVE10', discount: '10.00' }],
    refunds: [],
  };
}

/**
 * Tests the exact evaluation shared by preview and posting.
 */
function plan(input: WooOrder, settings = context) {
  return planOrder(
    snapshotOrder(input, [], context.timezone, range),
    settings,
    'WooCommerce 1 #123',
  );
}

/**
 * Covers recognition dates, line amounts, and rate identity.
 */
function approvedSale() {
  // Retain the pre-abstraction fingerprint for already posted WooPayments orders.
  expect(snapshotOrder(order(), [], context.timezone).financialHash).toBe(
    '78d76b972414a6ead85fddfdf59c588ed5ea02fd892d8c863d8120294da86569',
  );
  const { sale, issues } = plan(order());
  expect(issues).toEqual([]);
  expect(sale.date).toBe('2026-03-14');
  expect(sale.total).toBe(100);
  expect(sale.lines).toMatchObject([
    { incomeAccountId: 4, quantity: 2, amount: 90, tax: 9, taxRateId: 5 },
    { incomeAccountId: 8, amount: 1, tax: 0 },
  ]);
}
it(
  'applies the coupon once and converts the payment to the tenant calendar',
  approvedSale,
);

/** Keep variations, repeated products and custom lines aligned after saving a preview. */
it('uses only the store item links when tracking products', () => {
  const input = order();
  const line = input.line_items[0];
  const extra = {
    ...line,
    total: '0',
    subtotal: '0',
    total_tax: '0',
    taxes: [],
  };
  input.line_items.push(
    { ...extra, id: 3, product_id: 0 },
    { ...extra, id: 4, variation_id: 11 },
    { ...extra, id: 5 },
  );
  const snapshot: OrderSnapshot = JSON.parse(
    JSON.stringify(snapshotOrder(input, [], context.timezone)),
  );
  const tracked = {
    ...context,
    mappings: { ...context.mappings, confirmNonInventory: false },
    productItems: new Map<string, ChannelItem>([
      ['10', { id: 73, inventoryTracking: 'none' }],
      ['11', { id: 75, inventoryTracking: 'none' }],
    ]),
  };
  const { sale, issues } = planOrder(snapshot, tracked, 'Sale');
  expect(issues).toEqual([]);
  expect(
    sale.lines.map(
      /**
       * Include the trailing fee in the check for unlinked lines.
       */
      (entry) => entry.itemId,
    ),
  ).toEqual([73, undefined, 75, 73, undefined]);
  expect(
    planOrder(snapshot, context, 'Sale').sale.lines[0].itemId,
  ).toBeUndefined();
  tracked.productItems.set('11', { id: 75, inventoryTracking: 'batches' });
  expect(planOrder(snapshot, tracked, 'Sale').issues).toContainEqual(
    expect.stringMatching(/assign inventory batches/i),
  );
  tracked.productItems.delete('11');
  expect(planOrder(snapshot, tracked, 'Sale').issues).toContainEqual(
    expect.stringMatching(/sync orders again/i),
  );
});

/** Detect a same-price variation swap without flagging invoices posted before product tracking. */
it('checks product identity only for tracked postings', () => {
  const input = order();
  const original = snapshotOrder(input, [], context.timezone);
  const legacy = { ...original, productIds: undefined };
  expect(
    planOrder(legacy, { ...context, productItems: new Map() }, 'Sale').issues,
  ).toContainEqual(expect.stringMatching(/sync orders again/i));
  input.line_items[0].variation_id = 11;
  const changed = snapshotOrder(input, [], context.timezone);
  expect(matchesPostedSale(changed, original.financialHash)).toBe(true);
  expect(matchesPostedSale(changed, trackedSaleHash(original))).toBe(false);
  expect(matchesPostedSale(original, trackedSaleHash(original))).toBe(true);
});

/**
 * Checks the collection evidence and payment identity required for cash on delivery.
 */
function cashOnDelivery() {
  const input = {
    ...order(),
    payment_method: 'cod',
    payment_method_title: 'Cash on delivery',
    transaction_id: '',
    status: 'completed',
  };
  const settings = {
    ...context,
    mappings: {
      ...context.mappings,
      gateways: [{ method: 'cod', clearingAccountId: 8 }],
    },
  };
  // Historical cash sales store the raw gateway and an empty transaction ID.
  const saved = JSON.parse(
    JSON.stringify(snapshotOrder(input, [], context.timezone, range)),
  );
  expect(saved).toMatchObject({
    method: 'cod',
    transactionId: '',
    financialHash:
      '2123912209c44ad4bcd2d8ad8faab14a5d0a333b2233eef3838103b1564d1759',
  });
  const result = planOrder(saved, settings, 'WooCommerce 1 #123');
  expect(result.issues).toEqual([]);
  expect(result.sale).toMatchObject({
    paymentKind: 'cashOnDelivery',
    clearingAccountId: 8,
    transactionId: 'WooCommerce 1 #123 COD',
  });
  expect(
    plan({ ...input, transaction_id: 'cash_receipt_2' }, settings).sale
      .transactionId,
  ).toBe('cash_receipt_2');
  expect(plan(input).issues).toContainEqual(
    expect.stringMatching(/Map cash on delivery/),
  );
  for (const change of [
    { status: 'processing' },
    { date_paid_gmt: null },
    { transaction_id: 'invalid receipt!' },
    { refunds: [{ id: 2, total: '-1.00' }] },
  ]) {
    expect(
      plan({ ...input, ...change }, settings).issues.length,
    ).toBeGreaterThan(0);
  }
}
it(
  'allows completed and paid cash on delivery with a mapped deposit account',
  cashOnDelivery,
);

/**
 * A mapping alone cannot turn an unknown payment into a confirmed collection.
 */
function unverifiedGateway() {
  const input = { ...order(), payment_method: 'unknown_method' };
  const mapped = {
    ...context.mappings,
    gateways: [{ method: input.payment_method, clearingAccountId: 8 }],
  };
  expect(plan(input, { ...context, mappings: mapped }).issues).toContainEqual(
    expect.stringMatching(/manual review/),
  );
  expect(plan({ ...order(), transaction_id: '' }).issues).toContainEqual(
    expect.stringMatching(/payment reference/),
  );
}
it('retains the payment evidence rules for non-cash orders', unverifiedGateway);

/**
 * Accepts a whole-unit order in every currency, including zero-decimal codes.
 */
function catalogCurrencies() {
  const input = order();
  for (const [currency, metadata] of Object.entries(Currencies)) {
    expect(currencyDecimals(currency)).toBe(metadata.decimal_digits);
    const { issues } = plan({ ...input, currency }, { ...context, currency });
    expect(issues).toEqual([]);
  }
}
it(
  'uses the Bigcapital currency catalog for every base currency',
  catalogCurrencies,
);

/**
 * Checks that significant fractional units survive all source totals and tax checks.
 */
function dinarOrder(currency: string): WooOrder {
  const input = order();
  input.currency = currency;
  input.line_items[0].subtotal = '100.01100000';
  input.line_items[0].total = '90.01000000';
  input.line_items[0].total_tax = '9.00100000';
  input.line_items[0].taxes[0].total = '9.001';
  input.tax_lines[0].tax_total = '9.001';
  input.discount_total = '10.001';
  input.coupon_lines[0].discount = input.discount_total;
  input.shipping_lines = [
    {
      id: 8,
      method_id: 'flat_rate',
      method_title: 'Delivery',
      total: '0.010',
      total_tax: '0.001',
      taxes: [{ id: 11, total: '0.001' }],
    },
  ];
  input.tax_lines[0].shipping_tax_total = '0.001';
  input.shipping_total = '0.010';
  input.shipping_tax = '0.001';
  input.fee_lines[0].total = '1.003';
  input.total_tax = '9.002';
  input.total = '100.025';
  return input;
}

/**
 * Uses the currency precision for all amounts and checks native tax storage separately.
 */
function threeDecimalOrders(currency: string) {
  const settings = { ...context, currency };
  const input = dinarOrder(currency);
  const { sale, issues } = plan(input, settings);
  expect(issues).toEqual([]);
  expect(sale.total).toBe(100.025);
  expect(sale.lines).toMatchObject([
    { amount: 90.01, tax: 9.001 },
    { amount: 0.01, tax: 0.001 },
    { amount: 1.003, tax: 0 },
  ]);
  expect(
    plan(input, { ...settings, invoiceTaxDecimals: 2 }).issues,
  ).toContainEqual(expect.stringMatching(/migration/));
  expect(
    plan({ ...order(), currency }, { ...settings, invoiceTaxDecimals: 2 })
      .issues,
  ).toEqual([]);
  for (const change of [
    { total: '100.024' },
    { shipping_tax: '0.002' },
    { discount_total: '10.002' },
    { total_tax: '9.001' },
    { shipping_total: '0.011' },
  ]) {
    expect(plan({ ...input, ...change }, settings).issues).toContainEqual(
      expect.stringMatching(/differ from the WooCommerce totals/),
    );
  }
  input.line_items[0].taxes[0].total = '9.002';
  expect(plan(input, settings).issues).toContainEqual(
    expect.stringMatching(/inconsistent taxes/),
  );
}
it.each(['LYD', 'KWD', 'IQD'])(
  'reconciles %s down to the last minor unit',
  threeDecimalOrders,
);

/**
 * Keeps over-precision source amounts visible and blocks any rounding into a valid sale.
 */
function excessPrecision(currency: string, fee: string, total: string) {
  const input = order();
  input.currency = currency;
  input.fee_lines[0].total = fee;
  input.total = total;
  const result = plan(input, { ...context, currency });
  expect(result.issues).toContainEqual(expect.stringMatching(/precision/));
  expect(result.sale.total).toBe(Number(total));
}
it.each([
  ['JPY', '1.1', '100.1'],
  ['USD', '1.001', '100.001'],
  ['LYD', '1.0001', '100.0001'],
  ['BTC', '1.00000001', '100.00000001'],
])('holds amounts that cannot be represented exactly for %s', excessPrecision);

/**
 * Verifies that discovery cannot bypass source or mapping holds.
 */
function blockedOrders() {
  const input = order();
  const changes: Partial<WooOrder>[] = [
    { status: 'on-hold' },
    { status: 'cancelled' },
    { payment_method: 'cod' },
    { currency: 'EUR' },
    { date_paid_gmt: null },
    { transaction_id: '' },
    { total: '99.99' },
    { total_tax: '8.99' },
    { discount_total: '9.99' },
    { shipping_total: '0.01' },
    { date_paid_gmt: '2025-02-01T00:00:00' },
    { refunds: [{ id: 4, total: '-10.00' }] },
    { tax_lines: [{ ...input.tax_lines[0], compound: true }] },
    { line_items: [{ ...input.line_items[0], quantity: 0.5 }] },
  ];
  for (const change of changes)
    expect(plan({ ...input, ...change }).issues.length).toBeGreaterThan(0);
  expect(
    plan(input, { ...context, rates: new Map([[5, 9]]) }).issues.length,
  ).toBeGreaterThan(0);
  expect(
    plan(input, { ...context, timezone: 'UTC' }).issues.length,
  ).toBeGreaterThan(0);
  expect(
    plan(input, { ...context, mappings: undefined }).issues.length,
  ).toBeGreaterThan(0);
}
it(
  'holds unconfirmed payments, refunds, prior periods and unreproducible orders',
  blockedOrders,
);

/**
 * Counts duplicate provider refund summaries once and retains late refunds.
 */
function refundDiscovery() {
  const input = dinarOrder('LYD');
  input.refunds = [{ id: 13, total: '-10.00100000' }];
  const refund = {
    id: 13,
    parent_id: input.id,
    date_created_gmt: '2026-03-18T00:00:00',
    refunded_payment: false,
    amount: '10.001',
    line_items: [],
  };
  const snapshot = snapshotOrder(
    input,
    [refund, { ...refund, id: 14, amount: '3.502' }],
    context.timezone,
    range,
  );
  expect(snapshot.refundTotal).toBe(13.503);
  expect(snapshot.issues).toContainEqual(expect.stringContaining('Refund'));
}
it(
  'combines independently discovered refunds without double counting',
  refundDiscovery,
);

/**
 * Supplies a dated credit with no gateway payout unless WooCommerce confirms it.
 */
function refund(id: number, amount: string): WooRefund {
  return {
    id,
    parent_id: 123,
    date_created_gmt: '2026-03-18T01:00:00',
    amount,
    refunded_payment: false,
    line_items: [],
  };
}

/**
 * Covers the local paid cash order, a manual partial credit and a later confirmed balance.
 */
function cashRefunds() {
  const input = order();
  input.currency = 'LYD';
  input.status = 'completed';
  input.payment_method = 'cod';
  input.transaction_id = '';
  input.fee_lines = [];
  input.total = '1000';
  input.total_tax = '0';
  input.discount_total = '0';
  input.tax_lines = [];
  input.coupon_lines = [];
  Object.assign(input.line_items[0], {
    quantity: 1,
    subtotal: '1000',
    total: '1000',
    total_tax: '0',
    subtotal_tax: '0',
    taxes: [],
  });
  const original = snapshotOrder(input, [], context.timezone);
  input.refunds = [{ id: 19, total: '-432.00000000' }];
  const first = refund(19, '432');
  const partial = snapshotOrder(input, [first, first], context.timezone);
  const withCustomer = snapshotOrder(
    { ...input, billing: { email: 'buyer@example.com' } },
    [first, first],
    context.timezone,
  );
  expect(withCustomer.sourceHash).toBe(partial.sourceHash);
  expect(withCustomer.orderHash).toBe(partial.orderHash);
  expect(partial.issues).toEqual([]);
  expect(partial.financialHash).toBe(original.financialHash);
  expect(partial.sourceHash).not.toBe(original.sourceHash);
  expect(partial.refundTotal).toBe(432);
  expect(partial.refunds).toEqual([
    {
      id: '19',
      date: '2026-03-17',
      amount: 432,
      paid: false,
      lines: [{ lineIndex: 0, amount: 432, tax: 0 }],
    },
  ]);
  input.status = 'refunded';
  input.refunds.unshift({ id: 20, total: '-568' });
  const second = { ...refund(20, '568'), refunded_payment: true };
  const full = snapshotOrder(input, [second, first], context.timezone);
  expect(full.issues).toEqual([]);
  expect(full.financialHash).toBe(original.financialHash);
  expect(full.refundTotal).toBe(1000);
  expect(full.refunds[0]).toEqual(partial.refunds[0]);
  expect(full.refunds[1]).toMatchObject({ amount: 568, paid: true });
  expect(snapshotOrder(input, [first, second], context.timezone)).toEqual(full);
  const confirmed = { ...first, refunded_payment: true };
  expect(
    snapshotOrder(input, [confirmed, second], context.timezone).sourceHash,
  ).not.toBe(full.sourceHash);
}
it(
  'keeps the original sale identity through partial and full cash refunds',
  cashRefunds,
);

/**
 * Preserves discounted merchandise, shipping and customer fee tax allocations down to the minor unit.
 */
function itemizedRefunds() {
  const input = dinarOrder('LYD');
  const credit = refund(40, '50.514');
  credit.line_items = [
    {
      ...input.line_items[0],
      id: 91,
      quantity: -1,
      total: '-45',
      total_tax: '-4.50',
      taxes: [{ id: 11, total: '-4.5' }],
      meta_data: [{ key: '_refunded_item_id', value: '1' }],
    },
  ];
  credit.shipping_lines = [
    {
      ...input.shipping_lines[0],
      id: 92,
      total: '-0.010',
      total_tax: '-0.001',
      taxes: [{ id: 11, total: '-0.001' }],
    },
  ];
  credit.tax_lines = [
    {
      ...input.tax_lines[0],
      tax_total: '-4.50',
      shipping_tax_total: '-0.001',
    },
  ];
  credit.fee_lines = [{ ...input.fee_lines[0], id: 93, total: '-1.003' }];
  input.refunds = [
    { id: 40, total: '-50.514' },
    { id: 41, total: '-49.511' },
  ];
  input.status = 'refunded';
  const result = snapshotOrder(
    input,
    [credit, refund(41, '49.511')],
    context.timezone,
  );
  expect(result.issues).toEqual([]);
  expect(result.refunds[0].lines).toEqual([
    { lineIndex: 0, amount: 45, tax: 4.5 },
    { lineIndex: 1, amount: 0.01, tax: 0.001 },
    { lineIndex: 2, amount: 1.003, tax: 0 },
  ]);
  expect(result.refunds[1].lines).toEqual([
    { lineIndex: 0, amount: 45.01, tax: 4.501 },
  ]);
}
it(
  'reconciles itemized and full balance refunds across income categories',
  itemizedRefunds,
);

/**
 * Rejects missing, inconsistent and excessive amounts without rounding or inventing an allocation.
 */
function invalidRefunds() {
  const input = order();
  const full = refund(42, '100');
  input.status = 'refunded';
  input.refunds = [{ id: 42, total: '-100' }];
  expect(snapshotOrder(input, [full], context.timezone).issues).toEqual([]);
  for (const details of [
    [],
    [{ ...full, amount: '99.99' }],
    [{ ...full, parent_id: 1 }],
    [{ ...full, date_created_gmt: '2026-03-14T00:00:00' }],
    [full, refund(43, '0.01')],
    [full, { ...full, refunded_payment: true }],
  ]) {
    expect(
      snapshotOrder(input, details, context.timezone).issues,
    ).toContainEqual(expect.stringMatching(/refund/i));
  }
  input.status = 'completed';
  input.refunds = [];
  const line = {
    ...input.line_items[0],
    id: 90,
    quantity: -1,
    total: '-11.00',
    total_tax: '-1.10',
    taxes: [{ id: 11, total: '-1.10' }],
  };
  const credit = { ...refund(42, '12.10'), line_items: [line] };
  expect(snapshotOrder(input, [credit], context.timezone).issues).toEqual([]);
  for (const change of [
    { quantity: -3 },
    { total_tax: '-1.11' },
    { taxes: [{ id: 88, total: '-1.10' }] },
    { meta_data: [{ key: '_refunded_item_id', value: '999' }] },
  ]) {
    const detail = { ...credit, line_items: [{ ...line, ...change }] };
    expect(
      snapshotOrder(input, [detail], context.timezone).issues,
    ).toContainEqual(expect.stringMatching(/refund/i));
  }
  const repeated = [credit, { ...credit, id: 43 }, { ...credit, id: 44 }];
  expect(
    snapshotOrder(input, repeated, context.timezone).issues,
  ).toContainEqual(expect.stringMatching(/quantity/));
}
it('blocks conflicting, ambiguous or excessive refunds', invalidRefunds);

/**
 * Rejects reversed and oversized windows while including the end of the final day.
 */
function dateBounds() {
  expect(range.to.toISOString()).toBe('2026-04-01T00:00:00.000Z');
  for (const toDate of ['2026-04-01', '2026-02-28']) {
    expect(
      /**
       * Try to extend or reverse the date range.
       */
      () => previewWindow({ fromDate: '2026-03-01', toDate }),
    ).toThrow(BadRequestException);
  }
}
it('limits scans to 31 complete UTC dates', dateBounds);

/**
 * Checks the actual application pipe for leaks from any invalid connection field.
 */
async function validationPrivacy() {
  const key = 'ck_' + '1'.repeat(40);
  const secret = 'cs_' + '2'.repeat(40);
  const pipe = new ValidationPipe();
  const result = await pipe
    .transform(
      { name: '', consumerKey: key, consumerSecret: secret },
      { type: 'body', metatype: AuthorizeWooCommerceDto },
    )
    .catch(
      /**
       * Inspect the same serialized response sent by the API.
       */
      (error: BadRequestException) => JSON.stringify(error.getResponse()),
    );
  expect(result).toContain('name');
  expect(result).not.toContain(key);
  expect(result).not.toContain(secret);
}
it(
  'keeps WooCommerce API credentials out of validation errors',
  validationPrivacy,
);
