import { bignumber, type BigNumber } from 'mathjs';
import * as moment from 'moment-timezone';
import {
  currencyDecimals,
  ledgerDecimals,
} from '@/modules/SalesChannels/ChannelMoney';
import {
  fingerprint,
  OrderSnapshot,
} from '@/modules/SalesChannels/ChannelOrderPreview';
import type {
  ShopifyLine,
  ShopifyMoney,
  ShopifyOrderPage,
} from './ShopifyOrders.graphql';

type Order = ShopifyOrderPage['order'];
type Amount = (bag: ShopifyMoney) => BigNumber;

/** Distinguishes validated merchandise quantities from shipping line charges. */
function isProduct(
  line: ShopifyLine,
): line is Order['lineItems']['nodes'][number] {
  return 'quantity' in line;
}

/** Keeps comparisons stable when Shopify returns arrays in a different order. */
function byId(a: { id?: string }, b: { id?: string }) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Recognizes the machine gateway ID and its Shopify payment gateway label. */
function shopifyPayments(value: string) {
  return value === 'shopify_payments' || value === 'Shopify Payments';
}

/** Selects a single verified payment and permits only its matching parent authorization. */
function collection(
  order: Order,
  amount: Amount,
  total: BigNumber,
  issues: Set<string>,
) {
  const successful = order.transactions.filter(
    /** An authorization reserves funds without collecting them. */
    (tx) =>
      tx.status === 'SUCCESS' && (tx.kind === 'SALE' || tx.kind === 'CAPTURE'),
  );
  const payment = successful.length === 1 ? successful[0] : null;
  const gateway = payment?.gateway ?? order.paymentGatewayNames[0] ?? '';
  if (
    order.paymentGatewayNames.length !== 1 ||
    !shopifyPayments(order.paymentGatewayNames[0]) ||
    !shopifyPayments(payment?.gateway)
  )
    issues.add('Only one Shopify Payments tender is supported.');
  if (
    order.displayFinancialStatus !== 'PAID' ||
    !order.fullyPaid ||
    !amount(order.totalOutstandingSet).isZero() ||
    !amount(order.totalReceivedSet).eq(total)
  )
    issues.add('The Shopify order is not fully paid.');
  if (!payment?.processedAt)
    issues.add(
      'A single successful sale or capture with a payment date is required.',
    );
  const authorization =
    payment?.kind === 'CAPTURE' ? payment.parentTransaction?.id : null;
  if (
    (payment?.kind === 'CAPTURE' &&
      (!authorization || order.transactions.length !== 2)) ||
    (payment?.kind === 'SALE' &&
      (payment.parentTransaction || order.transactions.length !== 1))
  )
    issues.add('Check the payment and its authorization before posting.');
  for (const tx of order.transactions) {
    if (tx.test || tx.manualPaymentGateway || !shopifyPayments(tx.gateway))
      issues.add('Test, manual or third-party payments require review.');
    if (tx.settlementCurrency && tx.settlementCurrency !== order.currencyCode)
      issues.add('Settlement currency differs from the order currency.');
    if (
      tx !== payment &&
      !(
        tx.id === authorization &&
        tx.kind === 'AUTHORIZATION' &&
        tx.status === 'SUCCESS'
      )
    )
      issues.add(
        'Additional or conflicting Shopify transactions require review.',
      );
    if (!amount(tx.amountSet).eq(total))
      issues.add('Transaction amount differs from the full order total.');
  }
  return {
    paidAt: payment?.processedAt,
    method: shopifyPayments(gateway) ? 'shopify_payments' : gateway,
    transactionId: payment?.id ?? '',
  };
}

/** Normalizes net sales once and verifies Shopify's inclusive or exclusive pricing and allocations. */
function saleLines(
  { order, shop }: ShopifyOrderPage,
  amount: Amount,
  total: BigNumber,
  tax: BigNumber,
  issues: Set<string>,
) {
  const lines: OrderSnapshot['lines'] = [];
  const taxRates: Record<string, number> = {};
  const taxLabels: Record<string, string> = {};
  let netTotal = bignumber(0);
  let taxTotal = bignumber(0);
  let discounts = bignumber(0);
  let shippingTotal = bignumber(0);

  /** Validates the tax remitter, calculates the original discount and groups rates within the shop. */
  function addLine(line: ShopifyLine) {
    const product = isProduct(line);
    let lineTax = bignumber(0);
    let rateId: string;
    if (line.taxLines.length > 1)
      issues.add('Multiple taxes on a single Shopify line require review.');
    for (const entry of line.taxLines) {
      lineTax = lineTax.plus(amount(entry.priceSet));
      if (entry.channelLiable !== false)
        issues.add('Only confirmed merchant-remitted tax can be posted.');
      if (
        entry.rate === null ||
        entry.rate < 0 ||
        entry.rate > 1 ||
        !entry.title.trim()
      ) {
        issues.add('Check the Shopify tax name and percentage.');
        continue;
      }
      const rate = bignumber(entry.rate).times(100).toNumber();
      rateId =
        's' +
        fingerprint(
          shop.id,
          entry.source,
          entry.title,
          rate,
          entry.channelLiable,
        ).slice(0, 32);
      taxRates[rateId] = rate;
      taxLabels[rateId] =
        `${entry.title} (${rate}%)${entry.source ? ' · ' + entry.source : ''}`;
    }
    let discount = bignumber(0);
    for (const allocation of line.discountAllocations)
      discount = discount.plus(amount(allocation.allocatedAmountSet));
    const included = order.taxesIncluded ? lineTax : bignumber(0);
    let net: BigNumber;
    let quantity = 1;
    let original: BigNumber;
    if (product) {
      quantity = line.quantity;
      if (line.isGiftCard)
        issues.add('Gift card sales require separate liability accounting.');
      if (!quantity || quantity !== line.currentQuantity)
        issues.add('Changed or removed items require review.');
      original = amount(line.originalTotalSet);
      net = amount(line.priceAfterAllDiscountsBeforeTaxesSet);
    } else {
      const shipping = amount(line.discountedPriceSet);
      original = amount(line.originalPriceSet);
      shippingTotal = shippingTotal.plus(shipping);
      net = shipping.minus(included);
    }
    if (net.lt(0) || !original.minus(discount).eq(net.plus(included)))
      issues.add(
        'Shopify prices, taxes and discount allocations do not agree.',
      );
    netTotal = netTotal.plus(net);
    taxTotal = taxTotal.plus(lineTax);
    discounts = discounts.plus(discount);
    lines.push({
      kind: product ? 'product' : 'shipping',
      description: line.title,
      quantity,
      amount: net.toNumber(),
      tax: lineTax.toNumber(),
      ...(rateId && { rateId }),
    });
  }
  for (const line of order.lineItems.nodes) addLine(line);
  for (const line of order.shippingLines.nodes) addLine(line);
  if (
    !order.lineItems.nodes.length ||
    !netTotal.plus(taxTotal).eq(total) ||
    !taxTotal.eq(tax) ||
    !discounts.eq(amount(order.currentTotalDiscountsSet)) ||
    !shippingTotal.eq(amount(order.currentShippingPriceSet))
  )
    issues.add(
      'Line amounts, shipping, discounts or taxes differ from the Shopify totals.',
    );
  return { lines, taxRates, taxLabels };
}

/** Reduces one complete Shopify order to the facts needed for review and an immutable payment claim. */
export function snapshotShopifyOrder(
  data: ShopifyOrderPage,
  timezone: string,
  window?: { from: Date; to: Date },
): OrderSnapshot {
  const { order, shop } = data;
  const currency = order.currencyCode;
  const precision = Math.min(currencyDecimals(currency), ledgerDecimals);
  const issues = new Set<string>();

  /** Compares both currency representations as decimals before converting approved totals to numbers. */
  function amount({ shopMoney, presentmentMoney }: ShopifyMoney) {
    const value = bignumber(shopMoney.amount);
    if (
      shopMoney.currencyCode !== currency ||
      presentmentMoney.currencyCode !== currency ||
      !value.eq(presentmentMoney.amount)
    )
      issues.add('Shop and presentment amounts or currencies differ.');
    if (value.lt(0) || value.gte(1e10) || value.decimalPlaces() > precision)
      issues.add(
        'A Shopify amount exceeds the currency or ledger precision or range.',
      );
    return value;
  }

  if (
    shop.currencyCode !== currency ||
    order.presentmentCurrencyCode !== currency
  )
    issues.add('Shop, order and payment currencies must agree.');
  if (order.sourceName !== 'web')
    issues.add('Only Shopify online store orders are supported.');
  if (order.test) issues.add('Test orders cannot be posted.');
  if (
    order.cancelledAt ||
    order.edited ||
    order.returnStatus !== 'NO_RETURN' ||
    order.disputes.length
  )
    issues.add(
      'Cancelled, edited, returned or disputed orders require review.',
    );
  if (order.estimatedTaxes || order.taxExempt)
    issues.add('Estimated taxes and tax exemptions require review.');
  if (
    !amount(order.totalTipReceivedSet).isZero() ||
    (order.currentTotalDutiesSet &&
      !amount(order.currentTotalDutiesSet).isZero()) ||
    (order.currentTotalAdditionalFeesSet &&
      !amount(order.currentTotalAdditionalFeesSet).isZero())
  )
    issues.add('Tips, duties and additional fees require review.');
  const total = amount(order.totalPriceSet);
  const tax = amount(order.currentTotalTaxSet);
  const refunded = amount(order.totalRefundedSet);
  if (
    !total.gt(0) ||
    !total.eq(amount(order.originalTotalPriceSet)) ||
    !total.eq(amount(order.currentTotalPriceSet))
  )
    issues.add('A positive, unchanged Shopify order total is required.');
  if (order.refunds.length || !refunded.isZero())
    issues.add(
      'Refund detected. Review the credit and return of money separately.',
    );

  order.transactions.sort(byId);
  order.refunds.sort(byId);
  order.disputes.sort(byId);
  order.lineItems.nodes.sort(byId);
  order.shippingLines.nodes.sort(byId);
  const { paidAt, method, transactionId } = collection(
    order,
    amount,
    total,
    issues,
  );
  const paymentDate = moment.parseZone(paidAt ?? order.createdAt);
  const facts = {
    orderId: order.id,
    number: order.name,
    sourceStatus: order.displayFinancialStatus ?? 'UNKNOWN',
    date: paymentDate.clone().tz(timezone).format('YYYY-MM-DD'),
    currency,
    total: total.toNumber(),
    tax: tax.toNumber(),
    refundTotal: refunded.toNumber(),
    method,
    transactionId,
    ...saleLines(data, amount, total, tax, issues),
    issues: [...issues],
  };
  // Ignore pagination cursors and unrelated updates, but bind approval to all
  // source evidence including captures, original line IDs and discount splits.
  const { updatedAt: _updatedAt, lineItems, shippingLines, ...header } = order;
  const evidence = fingerprint(
    'shopify-v1',
    shop,
    header,
    lineItems.nodes,
    shippingLines.nodes,
  );
  return {
    ...facts,
    timezone,
    outsideWindow:
      !!window &&
      (!paidAt ||
        paymentDate.valueOf() < window.from.getTime() ||
        paymentDate.valueOf() >= window.to.getTime()),
    sourceHash: evidence,
    financialHash: fingerprint(evidence, facts),
  };
}
