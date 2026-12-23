import type Stripe from 'stripe';
import { previewWindow } from '@/modules/SalesChannels/ChannelOrderPreview';
import { stripeCheckoutFixture } from './StripeCheckout.fixture';
import { snapshotStripeCheckout } from './StripeCheckout.snapshot';

const zone = 'America/New_York';
const window = previewWindow(
  { fromDate: '2026-03-08', toDate: '2026-03-08' },
  zone,
);

/** Checks only the reviewed accounting evidence survives the projection. */
function previewPaymentLink() {
  const { session, item } = stripeCheckoutFixture();
  const row = snapshotStripeCheckout(session, [item], zone, window);
  expect(row).toMatchObject({
    orderId: session.id,
    sourceStatus: 'paid',
    date: '2026-03-08',
    timezone: zone,
    currency: 'USD',
    method: 'stripe',
    transactionId: 'pi_123',
    total: 110,
    tax: 0,
    refundTotal: 0,
    lines: [
      {
        kind: 'product',
        description: 'Workshop',
        quantity: 1,
        amount: 110,
        tax: 0,
      },
    ],
    outsideWindow: false,
    issues: [],
  });
  expect(JSON.stringify(row)).not.toMatch(/private|buyer@example.org/);
}

it(
  'previews a captured Payment Link using the workspace charge date without buyer data',
  previewPaymentLink,
);

it.each([
  ['jpy', 11000],
  ['mga', 11000],
  ['usd', 110],
  ['isk', 110],
  ['ugx', 110],
  ['twd', 110],
  ['kwd', 11],
] as const)(
  'uses Stripe charge units for %s',
  /** Converts each integer only after price validation. */
  (currency, expected) => {
    const { session, item } = stripeCheckoutFixture(currency);
    const row = snapshotStripeCheckout(session, [item], zone);
    expect(row.issues).toEqual([]);
    expect(row.total).toBe(expected);
    expect(row.lines[0].amount).toBe(expected);
  },
);

/** Models one fully taxable line at a known rate. */
function vat(amount: number, inclusive = false): Stripe.LineItem.Tax {
  return {
    amount,
    rate: {
      id: inclusive ? 'txr_gross' : 'txr_net',
      percentage: 10,
      effective_percentage: 10,
      inclusive,
      display_name: 'VAT',
      livemode: true,
    } as Stripe.TaxRate,
    taxability_reason: 'standard_rated',
    taxable_amount: amount * 10,
  };
}

/** Ensures each levy maps by its Stripe identity and tax appears exactly once. */
function reconcileStripeTax() {
  const { session, item } = stripeCheckoutFixture();
  session.total_details = {
    amount_discount: 1100,
    amount_shipping: 1000,
    amount_tax: 1000,
  };
  session.shipping_cost = {
    amount_subtotal: 1000,
    amount_tax: 100,
    amount_total: 1100,
    shipping_rate: 'shr_123',
    taxes: [vat(100)],
  };
  item.amount_discount = 1100;
  item.amount_total = 9900;
  item.amount_tax = 900;
  item.taxes = [vat(900, true)];
  item.quantity = 2;
  const row = snapshotStripeCheckout(session, [item], zone);
  expect(row.issues).toEqual([]);
  expect(row.tax).toBe(10);
  expect(row.lines).toMatchObject([
    { kind: 'product', amount: 90, tax: 9, quantity: 2 },
    { kind: 'shipping', amount: 10, tax: 1, quantity: 1 },
  ]);
  expect(row.lines[0].rateId).not.toBe(row.lines[1].rateId);
  for (const line of row.lines) {
    expect(line.rateId).toMatch(/^s[a-f0-9]{32}$/);
    expect(row.taxRates[line.rateId]).toBe(10);
    expect(row.taxLabels[line.rateId]).toContain('VAT');
  }
}

it(
  'reconciles a discounted tax-inclusive product and an exclusive shipping price',
  reconcileStripeTax,
);

/** Checks the right edge is exclusive even across a daylight-saving change. */
function checkWindow() {
  const { session, item, charge } = stripeCheckoutFixture();
  charge.created++;
  const preview = snapshotStripeCheckout(session, [item], zone, window);
  expect(preview.outsideWindow).toBe(true);
  expect(preview.date).toBe('2026-03-09');
  expect(preview.sourceHash).toBe(
    snapshotStripeCheckout(session, [item], zone).sourceHash,
  );
}

it(
  'holds charge dates outside the preview independently of the approval hash',
  checkWindow,
);

/** Replays a sale with subsequent source edits. */
function replayCheckout() {
  const { session, item, charge } = stripeCheckoutFixture();
  /** Rebuilds a snapshot from the latest Stripe evidence. */
  function read() {
    return snapshotStripeCheckout(session, [item], zone);
  }
  const original = read();
  charge.billing_details.email = 'other@example.org';
  session.customer_email = 'other@example.org';
  expect(read()).toEqual(original);
  charge.id = 'ch_replaced';
  const replacement = read();
  expect(replacement.sourceHash).not.toBe(original.sourceHash);
  item.id = 'li_replaced';
  const edited = read();
  expect(edited.sourceHash).not.toBe(replacement.sourceHash);
  charge.amount_refunded = 150;
  const refunded = read();
  expect(refunded.issues).toContainEqual(expect.stringMatching(/refund/i));
  expect(refunded.refundTotal).toBe(1.5);
  expect(refunded.sourceHash).not.toBe(edited.sourceHash);
  expect(refunded.financialHash).not.toBe(edited.financialHash);
}

it(
  'ignores buyer edits while binding approval to line identity, charge identity and refunds',
  replayCheckout,
);

/** An incomplete collection cannot become a native paid invoice. */
function previewPendingPayment() {
  const { session, item } = stripeCheckoutFixture();
  session.payment_status = 'unpaid';
  session.payment_intent = null;
  const row = snapshotStripeCheckout(session, [item], zone);
  expect(row.sourceStatus).toBe('unpaid');
  expect(row.transactionId).toBe('');
  expect(row.issues.length).toBeGreaterThan(0);
}

it(
  'keeps unpaid asynchronous checkouts visible without inventing a charge',
  previewPendingPayment,
);

it.each([
  ['session', { livemode: false }],
  ['session', { mode: 'subscription' }],
  ['session', { status: 'expired' }],
  [
    'session',
    {
      metadata: { resource: 'SaleInvoice', saleInvoiceId: '5', tenantId: '8' },
    },
  ],
  ['session', { invoice: 'in_other' }],
  ['session', { currency_conversion: { source_currency: 'eur' } }],
  ['session', { automatic_tax: { enabled: true, status: 'failed' } }],
  ['session', { customer_details: { tax_exempt: 'reverse' } }],
  ['session', { payment_intent: 'pi_123' }],
  ['session', { total_details: null }],
  ['session', { amount_subtotal: 10999 }],
  ['intent', { status: 'processing' }],
  ['intent', { livemode: false }],
  ['intent', { amount_received: 10999 }],
  ['intent', { amount_capturable: 1 }],
  ['intent', { currency: 'eur' }],
  ['intent', { application: 'ca_app' }],
  ['intent', { capture_method: 'manual' }],
  [
    'intent',
    { payment_method_options: { card: { capture_method: 'manual' } } },
  ],
  ['intent', { latest_charge: 'ch_123' }],
  ['charge', { livemode: false }],
  ['charge', { paid: false }],
  ['charge', { captured: false }],
  ['charge', { status: 'failed' }],
  ['charge', { balance_transaction: null }],
  ['charge', { disputed: true }],
  ['charge', { refunded: true }],
  ['charge', { refunds: undefined }],
  [
    'charge',
    {
      refunds: {
        object: 'list',
        data: [{ status: 'failed' }],
        has_more: false,
      },
    },
  ],
  ['charge', { refunds: { object: 'list', data: [], has_more: true } }],
  ['charge', { amount_captured: 10999 }],
  ['charge', { amount_refunded: -1 }],
  ['charge', { currency: 'eur' }],
  ['charge', { payment_intent: 'pi_other' }],
  ['charge', { created: 0 }],
  ['charge', { payment_method_details: { type: 'sepa_debit' } }],
  ['charge', { transfer_data: { destination: 'acct_other' } }],
  ['item', { amount_discount: 100 }],
  ['item', { amount_tax: 200 }],
  ['item', { amount_total: 10999 }],
  ['item', { amount_total: 11000.5 }],
  ['item', { currency: 'eur' }],
  ['item', { quantity: 0 }],
  ['item', { taxes: [vat(0), vat(0)] }],
  ['item', { taxes: [vat(100)] }],
] as const)(
  'holds an unsupported %s change %j',
  /** Tests each inconsistent field against otherwise valid evidence. */
  (target, change) => {
    const data = stripeCheckoutFixture();
    Object.assign(data[target], change);
    const row = snapshotStripeCheckout(data.session, [data.item], zone);
    expect(row.issues.length).toBeGreaterThan(0);
  },
);

it.each([
  ['isk', 1001],
  ['ugx', 1001],
  ['usd', -1],
  ['jpy', 1e10],
  ['usd', 0],
  ['usd', 0.1],
] as const)(
  'prevents ambiguous minor units in %s with amount %s',
  /** Invalid or out-of-range values stay in review. */
  (currency, total) => {
    const { session, item } = stripeCheckoutFixture(currency, total);
    expect(
      snapshotStripeCheckout(session, [item], zone).issues.length,
    ).toBeGreaterThan(0);
  },
);
