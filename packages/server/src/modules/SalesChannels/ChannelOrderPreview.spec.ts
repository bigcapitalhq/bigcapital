import { shopifyRules } from '@/modules/EE/SalesChannels/Shopify/ShopifyRules';
import { BadRequestException } from '@nestjs/common';
import {
  ChannelContext,
  OrderSnapshot,
  planOrder,
  previewWindow,
} from './ChannelOrderPreview';

const rateId = 's' + '1'.repeat(32);
const settings: ChannelContext = {
  rules: shopifyRules,
  currency: 'USD',
  timezone: 'America/New_York',
  rates: new Map([[7, 10]]),
  mappingIssues: [],
  mappings: {
    version: 1,
    customerId: 2,
    salesAccountId: 3,
    shippingAccountId: 4,
    feeAccountId: 3,
    gateways: [{ method: 'shopify_payments', clearingAccountId: 5 }],
    taxes: [{ rateId, taxRateId: 7 }],
    confirmNonInventory: true,
  },
};
const paid: OrderSnapshot = {
  orderId: 'gid://shopify/Order/101',
  number: '#1001',
  sourceStatus: 'PAID',
  date: '2026-03-09',
  currency: 'USD',
  total: 110,
  tax: 10,
  refundTotal: 0,
  method: 'shopify_payments',
  transactionId: 'gid://shopify/OrderTransaction/201',
  lines: [
    {
      kind: 'product',
      description: 'Service',
      quantity: 2,
      amount: 90,
      tax: 9,
      rateId,
    },
    {
      kind: 'shipping',
      description: 'Shipping',
      quantity: 1,
      amount: 10,
      tax: 1,
      rateId,
    },
  ],
  issues: [],
  timezone: settings.timezone,
  outsideWindow: false,
  sourceHash: 'source',
  financialHash: 'financial',
  taxRates: { [rateId]: 10 },
  taxLabels: { [rateId]: 'VAT (10%)' },
};

it.each([
  [
    'America/New_York',
    '2026-03-08',
    '2026-03-08T05:00:00Z',
    '2026-03-09T04:00:00Z',
  ],
  [
    'America/New_York',
    '2026-11-01',
    '2026-11-01T04:00:00Z',
    '2026-11-02T05:00:00Z',
  ],
  [
    'Australia/Lord_Howe',
    '2026-10-04',
    '2026-10-03T13:30:00Z',
    '2026-10-04T13:00:00Z',
  ],
  [
    'America/Santiago',
    '2026-04-05',
    '2026-04-05T04:00:00Z',
    '2026-04-06T04:00:00Z',
  ],
])(
  'includes the entire local day in %s on %s',
  /** Resolves each calendar boundary in the workspace time zone at its own offset. */
  (timezone, date, from, to) => {
    expect(previewWindow({ fromDate: date, toDate: date }, timezone)).toEqual({
      from: new Date(from),
      to: new Date(to),
    });
  },
);

/** Checks the inclusive date limit independently of elapsed hours. */
function checkCalendarBounds() {
  const range = { fromDate: '2026-10-15', toDate: '2026-11-14' };
  const timezone = 'America/New_York';
  expect(previewWindow(range, timezone).to.toISOString()).toBe(
    '2026-11-15T05:00:00.000Z',
  );
  for (const toDate of ['2026-11-15', '2026-10-32', '2026-10-14']) {
    expect(
      /** Request an invalid calendar range. */
      () => previewWindow({ ...range, toDate }, timezone),
    ).toThrow(BadRequestException);
  }
  expect(
    /** Refuse an unknown workspace time zone. */
    () => previewWindow(range, 'Invalid/Zone'),
  ).toThrow(BadRequestException);
}

it(
  'counts calendar days across an autumn clock change and rejects invalid dates and zones',
  checkCalendarBounds,
);

/** Checks that the shared plan retains the full payment and order references. */
function planShopifySale() {
  const reference = 'Shopify 2 #101';
  const { sale, issues } = planOrder(paid, settings, reference);
  expect(issues).toEqual([]);
  expect(sale).toMatchObject({
    reference,
    total: 110,
    clearingAccountId: 5,
    transactionId: paid.transactionId,
    lines: [
      { amount: 90, tax: 9, taxRateId: 7, incomeAccountId: 3 },
      { amount: 10, tax: 1, taxRateId: 7, incomeAccountId: 4 },
    ],
  });
}

it(
  'plans a mapped Shopify sale with separate taxable shipping and the original payment identity',
  planShopifySale,
);

/** Protects against treating a status or a mapping alone as payment evidence. */
function rejectUnsupportedOrders() {
  for (const change of [
    { sourceStatus: 'AUTHORIZED' },
    { transactionId: '' },
    { method: 'cod' },
    { refundTotal: 49.5 },
    { outsideWindow: true },
    { issues: ['Test orders cannot be posted.'] },
  ]) {
    expect(
      planOrder({ ...paid, ...change }, settings, 'Shopify 2 #101').issues,
    ).not.toEqual([]);
  }
}

it(
  'holds unsupported collections, source exceptions and older payments even with valid accounts',
  rejectUnsupportedOrders,
);

/** Retains a useful explanation in place of an opaque source key. */
function explainTaxMismatch() {
  for (const context of [
    { ...settings, rates: new Map([[7, 11]]) },
    {
      ...settings,
      mappings: {
        ...settings.mappings,
        taxes: [{ rateId: '11', taxRateId: 7 }],
      },
    },
  ]) {
    const { issues } = planOrder(paid, context, 'Shopify 2 #101');
    expect(issues).toContain(
      'Map Shopify tax rate VAT (10%) to an active rate with the same percentage.',
    );
  }
}

it(
  'names the Shopify tax when the mapped rate changes or a WooCommerce rate ID is supplied',
  explainTaxMismatch,
);
