import * as moment from 'moment-timezone';
import type Stripe from 'stripe';
import {
  currencyDecimals,
  ledgerDecimals,
} from '@/modules/SalesChannels/ChannelMoney';
import {
  fingerprint,
  type OrderSnapshot,
} from '@/modules/SalesChannels/ChannelOrderPreview';

type Session = Stripe.Checkout.Session;
type CheckoutLine = Stripe.LineItem | Stripe.Checkout.Session.ShippingCost;

/** Reads the stable identity of an optional expanded Stripe object. */
function stripeId(value: string | { id: string } | null): string {
  return typeof value === 'string' ? value : (value?.id ?? '');
}

/** Validates Stripe charge units before converting to native decimal amounts. */
function stripeAmounts(currency: string, issues: Set<string>) {
  // Stripe still encodes whole ISK and UGX as hundredths, but charges whole MGA directly.
  const whole = currency === 'ISK' || currency === 'UGX';
  const decimals = whole
    ? 2
    : currency === 'MGA'
      ? 0
      : currencyDecimals(currency);
  const divisor = 10 ** decimals;
  /** Holds invalid amounts without introducing non-finite totals into the register. */
  function units(value: number) {
    if (
      !Number.isSafeInteger(value) ||
      value < 0 ||
      value >= 1e10 * divisor ||
      (whole && value % 100 !== 0) ||
      !Number.isInteger(decimals) ||
      decimals > ledgerDecimals
    ) {
      issues.add(
        'A Stripe amount exceeds the currency or ledger precision or range.',
      );
      return 0;
    }
    return value;
  }
  return { units, divisor };
}

/** Requires an unambiguous full collection from this checkout with no existing invoicing or transfers. */
function collection(session: Session, issues: Set<string>) {
  const intent =
    typeof session.payment_intent === 'string' ? null : session.payment_intent;
  const charge =
    typeof intent?.latest_charge === 'string' ? null : intent?.latest_charge;
  const intentId = stripeId(session.payment_intent);
  const transactionId = /^pi_[a-zA-Z0-9]{1,252}$/.test(intentId)
    ? intentId
    : '';
  if (
    session.mode !== 'payment' ||
    session.status !== 'complete' ||
    session.payment_status !== 'paid' ||
    session.subscription
  )
    issues.add(
      'A completed, paid one-time Stripe Checkout session is required.',
    );
  if (
    session.livemode !== true ||
    (intent && intent.livemode !== true) ||
    (charge && charge.livemode !== true)
  )
    issues.add('Stripe test payments cannot be posted.');
  if (
    session.invoice ||
    session.invoice_creation?.enabled ||
    intent?.invoice ||
    charge?.invoice ||
    session.metadata?.resource === 'SaleInvoice' ||
    session.metadata?.saleInvoiceId ||
    session.metadata?.paymentLinkId
  )
    issues.add(
      'This checkout is linked to an invoice. Check the existing payment before recording a sale.',
    );
  if (!intent || !charge) {
    if (session.payment_status === 'paid')
      issues.add('The Stripe payment intent or charge could not be verified.');
    return { charge, transactionId, intent };
  }
  if (
    intent.application ||
    intent.on_behalf_of ||
    intent.transfer_data ||
    intent.application_fee_amount ||
    charge.application ||
    charge.on_behalf_of ||
    charge.transfer_data ||
    charge.transfer ||
    charge.source_transfer ||
    charge.application_fee
  )
    issues.add('Stripe Connect or third-party payments require review.');
  if (
    !transactionId ||
    !/^ch_[a-zA-Z0-9]{1,252}$/.test(charge.id) ||
    stripeId(charge.payment_intent) !== transactionId ||
    intent.status !== 'succeeded' ||
    charge.status !== 'succeeded' ||
    charge.captured !== true ||
    charge.paid !== true ||
    intent.amount_capturable !== 0 ||
    intent.amount !== session.amount_total ||
    intent.amount_received !== session.amount_total ||
    charge.amount !== session.amount_total ||
    charge.amount_captured !== session.amount_total
  )
    issues.add('Verify the full payment and its matching Stripe charge.');
  // An automatic_async charge can already show success while the capture is still in progress.
  if (
    !['automatic', 'automatic_async'].includes(intent.capture_method) ||
    intent.payment_method_options?.card?.capture_method === 'manual' ||
    charge.payment_method_details?.type !== 'card' ||
    (intent.capture_method === 'automatic_async' &&
      !stripeId(charge.balance_transaction)) ||
    !Number.isSafeInteger(charge.created) ||
    charge.created < session.created ||
    !moment.unix(charge.created).isValid()
  )
    issues.add(
      'Only confirmed automatic card captures with a payment date are supported.',
    );
  if (
    session.currency_conversion ||
    intent.currency !== session.currency ||
    charge.currency !== session.currency
  )
    issues.add(
      'Checkout, payment and charge currencies must agree without conversion.',
    );
  // Stripe omits refund history by default, even when the net refunded amount is zero.
  if (
    charge.refunds?.object !== 'list' ||
    !Array.isArray(charge.refunds.data) ||
    typeof charge.refunds.has_more !== 'boolean'
  )
    issues.add('Check the refund history for this Stripe payment.');
  else if (
    charge.refunded !== false ||
    charge.amount_refunded !== 0 ||
    charge.refunds.data.length ||
    charge.refunds.has_more
  )
    issues.add(
      'Refund detected. Review the original sale and refund separately.',
    );
  if (
    charge.disputed !== false ||
    charge.review ||
    intent.review ||
    charge.fraud_details?.user_report === 'fraudulent' ||
    charge.fraud_details?.stripe_report === 'fraudulent'
  )
    issues.add('A disputed or flagged Stripe payment requires review.');
  if (intent.amount_details?.tip?.amount)
    issues.add('Record Stripe tips separately.');
  return { charge, transactionId, intent };
}

/** Converts complete Stripe line amounts to net sale lines and reconciles all totals in integer units. */
function saleLines(
  session: Session,
  items: Stripe.LineItem[],
  { units, divisor }: ReturnType<typeof stripeAmounts>,
  issues: Set<string>,
) {
  const lines: OrderSnapshot['lines'] = [];
  const taxRates: Record<string, number> = {};
  const taxLabels: Record<string, string> = {};
  let subtotal = 0;
  let discount = 0;
  let total = 0;
  let tax = 0;
  if (
    typeof session.automatic_tax?.enabled !== 'boolean' ||
    (session.automatic_tax.enabled &&
      session.automatic_tax.status !== 'complete') ||
    session.automatic_tax.liability?.type === 'account' ||
    (session.customer_details?.tax_exempt &&
      session.customer_details.tax_exempt !== 'none')
  )
    issues.add(
      'Verify Stripe tax calculation, exemptions and the account responsible for tax.',
    );

  /** Maps a single Stripe rate only when its taxable basis and treatment are known. */
  function mapTax(
    line: CheckoutLine,
    net: number,
    levy: number,
  ): string | undefined {
    const entry = line.taxes?.[0];
    const rate = entry?.rate;
    if (
      (line.taxes?.length ?? 0) > 1 ||
      (!entry && levy) ||
      (entry && entry.amount !== levy)
    )
      issues.add(
        'A Stripe line has missing, multiple or inconsistent tax amounts.',
      );
    if (!entry) return;
    if (
      !/^txr_[A-Za-z0-9]+$/.test(rate?.id) ||
      typeof rate.display_name !== 'string' ||
      !rate.display_name.trim() ||
      rate.livemode !== session.livemode ||
      typeof rate.inclusive !== 'boolean' ||
      !Number.isFinite(rate.percentage) ||
      rate.percentage < 0 ||
      rate.percentage > 100 ||
      (rate.effective_percentage != null &&
        rate.effective_percentage !== rate.percentage) ||
      (entry.taxable_amount != null && entry.taxable_amount !== net) ||
      (entry.taxability_reason &&
        !['standard_rated', 'reduced_rated', 'zero_rated'].includes(
          entry.taxability_reason,
        ))
    )
      issues.add(
        'Check the Stripe tax rate, tax treatment and taxable amount.',
      );
    else {
      const rateId = 's' + fingerprint('stripe', rate.id).slice(0, 32);
      if (rateId in taxRates && taxRates[rateId] !== rate.percentage)
        issues.add('The same Stripe tax rate has conflicting percentages.');
      taxRates[rateId] = rate.percentage;
      taxLabels[rateId] = `${rate.display_name} (${rate.percentage}%)`;
      return rateId;
    }
  }

  /** Preserves post-discount prices with the tax removed exactly once. */
  function addLine(line: CheckoutLine) {
    const product = 'object' in line;
    const original = units(line.amount_subtotal);
    const reduction = product ? units(line.amount_discount) : 0;
    const gross = units(line.amount_total);
    const levy = units(line.amount_tax);
    const net = gross - levy;
    const rateId = mapTax(line, net, levy);
    const inclusive = line.taxes?.[0]?.rate?.inclusive;
    if (net < 0 || original - reduction !== (inclusive ? gross : net))
      issues.add('Stripe prices, discounts and taxes do not agree.');
    if (product) {
      if (
        line.currency !== session.currency ||
        (line.price && line.price.currency !== session.currency)
      )
        issues.add('A Stripe line uses a different currency.');
      if (
        !Number.isSafeInteger(line.quantity) ||
        line.quantity <= 0 ||
        line.price?.recurring
      )
        issues.add('Check Stripe quantities and recurring items.');
      subtotal += original;
      discount += reduction;
    }
    total += gross;
    tax += levy;
    lines.push({
      kind: product ? 'product' : 'shipping',
      description: product
        ? typeof line.description === 'string'
          ? line.description
          : ''
        : 'Shipping',
      quantity: product
        ? Number.isSafeInteger(line.quantity)
          ? line.quantity
          : 0
        : 1,
      amount: net / divisor,
      tax: levy / divisor,
      ...(rateId && { rateId }),
    });
  }

  for (const item of items) addLine(item);
  const shipping = session.shipping_cost;
  if (shipping) addLine(shipping);
  const details = session.total_details;
  if (
    !items.length ||
    !total ||
    total !== session.amount_total ||
    subtotal !== session.amount_subtotal ||
    discount !== details?.amount_discount ||
    tax !== details?.amount_tax ||
    (details?.amount_shipping ?? 0) !== (shipping?.amount_subtotal ?? 0)
  )
    issues.add(
      'Stripe items, discounts, shipping or taxes differ from the checkout totals.',
    );
  return { lines, taxRates, taxLabels };
}

/** Projects the financial evidence needed to review a checkout without retaining buyer details or secrets. */
export function snapshotStripeCheckout(
  session: Session,
  lines: Stripe.LineItem[],
  timezone: string,
  window?: { from: Date; to: Date },
): OrderSnapshot {
  const currency = session.currency.toUpperCase();
  const issues = new Set<string>();
  const { units, divisor } = stripeAmounts(currency, issues);
  const { charge, transactionId, intent } = collection(session, issues);
  const date = moment.unix(charge?.created ?? session.created).tz(timezone);
  const facts = {
    orderId: session.id,
    number: session.id,
    sourceStatus: session.payment_status,
    date: date.format('YYYY-MM-DD'),
    currency,
    total: units(session.amount_total) / divisor,
    tax: units(session.total_details?.amount_tax) / divisor,
    refundTotal: charge ? units(charge.amount_refunded) / divisor : 0,
    method: 'stripe',
    transactionId,
    ...saleLines(session, lines, { units, divisor }, issues),
    issues: [...issues],
  };
  const sourceHash = fingerprint(
    'stripe-checkout-v1',
    facts,
    session.created,
    stripeId(session.payment_link),
    intent?.capture_method,
    charge?.id,
    charge?.created,
    stripeId(charge?.balance_transaction),
    stripeId(session.shipping_cost?.shipping_rate),
    lines.map(
      /** Include original prices and discount splits even when the net amount stays constant. */
      (line) => [
        line.id,
        line.price?.id,
        line.amount_subtotal,
        line.amount_discount,
      ],
    ),
  );
  return {
    ...facts,
    timezone,
    outsideWindow:
      !!window &&
      (date.valueOf() < window.from.getTime() ||
        date.valueOf() >= window.to.getTime()),
    sourceHash,
    financialHash: sourceHash,
  };
}
