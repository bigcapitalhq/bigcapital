import { bignumber, type BigNumber } from 'mathjs';
import * as moment from 'moment-timezone';
import { BadGatewayException } from '@nestjs/common';
import type { ChannelLineDto } from '@/modules/SalesChannels/SalesChannel.dto';
import {
  currencyDecimals,
  ledgerDecimals,
} from '@/modules/SalesChannels/ChannelMoney';
import {
  fingerprint,
  orderCustomer,
  type OrderSnapshot,
  type previewWindow,
} from '@/modules/SalesChannels/ChannelOrderPreview';
import type { WooOrder, WooRefund } from '../types/WooCommerce.types';
import { wooCommerceRules } from '../WooCommerceRules';
import { orderRefunds } from './WooOrderRefunds';
import { wooOrderCustomer } from './WooOrderCustomer';

// Keep full product details available during sync without serializing them into the register or financial hashes.
export const wooProductLines = Symbol('wooProductLines');
export interface WooOrderSnapshot extends OrderSnapshot {
  [wooProductLines]: WooOrder['line_items'];
}

/**
 * Reduces the provider order to accounting facts and conditions that require review.
 */
export function snapshotOrder(
  order: WooOrder,
  refunds: WooRefund[],
  timezone: string,
  window?: ReturnType<typeof previewWindow>,
): WooOrderSnapshot {
  const issues = new Set<string>();
  const lines: ChannelLineDto[] = [];
  const taxRates: Record<string, number> = {};
  const taxTotals = new Map<number, BigNumber>();
  const precision = currencyDecimals(order.currency);
  if (precision === undefined)
    issues.add('Check the WooCommerce currency code.');
  const moneyDate = moment.utc(
    order.date_paid_gmt || order.date_created_gmt,
    moment.ISO_8601,
    true,
  );
  if (!moneyDate.isValid())
    throw new BadGatewayException('Invalid WooCommerce order date.');
  const date = moneyDate.tz(timezone).format('YYYY-MM-DD');
  const total = amount(order.total);
  const tax = amount(order.total_tax);
  let netTotal = bignumber(0);
  let taxTotal = bignumber(0);
  let shipping = bignumber(0);
  let shippingTax = bignumber(0);
  let discount = bignumber(0);

  /**
   * Checks the original decimal string before any conversion to native numbers.
   */
  function amount(value: string): BigNumber {
    const numeric = bignumber(value);
    if (!Number.isFinite(numeric.toNumber()))
      throw new BadGatewayException('Invalid WooCommerce amount.');
    if (numeric.lt(0) || numeric.gte(1e10))
      issues.add('Negative or out-of-range amounts require review.');
    if (numeric.decimalPlaces() > precision)
      issues.add(
        `An amount exceeds the precision of ${order.currency} (${precision} decimal places).`,
      );
    else if (numeric.decimalPlaces() > ledgerDecimals)
      issues.add('An amount exceeds the precision of the accounting ledger.');
    return numeric;
  }

  /**
   * Maps Woo's post-discount amounts and separately checks each line's tax identity.
   */
  function addLine(
    source:
      | WooOrder['line_items'][number]
      | WooOrder['shipping_lines'][number]
      | WooOrder['fee_lines'][number],
    kind: ChannelLineDto['kind'],
    description: string,
    quantity = 1,
  ) {
    const net = amount(source.total);
    const lineTax = amount(source.total_tax);
    const rate = source.taxes[0];
    if (
      source.taxes.length > 1 ||
      (!rate && !lineTax.isZero()) ||
      (rate && !amount(rate.total).eq(lineTax))
    ) {
      issues.add('Multiple or inconsistent taxes on a line require review.');
    }
    if (rate)
      taxTotals.set(
        rate.id,
        (taxTotals.get(rate.id) ?? bignumber(0)).plus(lineTax),
      );
    if (kind === 'shipping') {
      shipping = shipping.plus(net);
      shippingTax = shippingTax.plus(lineTax);
    }
    netTotal = netTotal.plus(net);
    taxTotal = taxTotal.plus(lineTax);
    lines.push({
      kind,
      description,
      quantity,
      amount: net.toNumber(),
      tax: lineTax.toNumber(),
      ...(rate && { rateId: String(rate.id) }),
    });
    return net;
  }

  for (const item of order.line_items) {
    const net = addLine(item, 'product', item.name, item.quantity);
    discount = discount.plus(amount(item.subtotal)).minus(net);
  }
  for (const item of order.shipping_lines)
    addLine(item, 'shipping', item.method_title);
  for (const item of order.fee_lines) addLine(item, 'fee', item.name);

  for (const rate of order.tax_lines) {
    if (
      rate.compound ||
      rate.rate_percent == null ||
      rate.rate_id in taxRates ||
      !(taxTotals.get(rate.rate_id) ?? bignumber(0)).eq(
        amount(rate.tax_total).plus(amount(rate.shipping_tax_total)),
      )
    ) {
      issues.add('Check the source tax breakdown and percentage.');
    }
    taxRates[rate.rate_id] = rate.rate_percent;
    taxTotals.delete(rate.rate_id);
  }
  if (
    taxTotals.size > 0 ||
    !taxTotal.eq(tax) ||
    !shipping.eq(amount(order.shipping_total)) ||
    !shippingTax.eq(amount(order.shipping_tax)) ||
    !discount.eq(amount(order.discount_total)) ||
    !netTotal.plus(taxTotal).eq(total)
  ) {
    issues.add(
      'Line amounts, discounts, shipping or taxes differ from the WooCommerce totals.',
    );
  }

  const credits = orderRefunds(order, refunds, lines, timezone, amount, issues);
  if (!['processing', 'completed', 'refunded'].includes(order.status))
    issues.add('The order is not processing, completed or refunded.');
  if (!order.date_paid_gmt) issues.add('Waiting for payment confirmation.');
  const payment = wooCommerceRules.paymentMethods.get(order.payment_method);
  const cashOnDelivery = payment?.kind === 'cashOnDelivery';
  if (cashOnDelivery && !['completed', 'refunded'].includes(order.status))
    issues.add(
      'Cash on delivery requires a completed order. Verify collection in WooCommerce and sync orders again.',
    );
  if (!payment)
    issues.add(
      'This payment method requires manual review. Posting supports WooPayments and cash on delivery.',
    );
  if (
    !(cashOnDelivery && order.transaction_id === '') &&
    !/^[A-Za-z0-9_-]{1,191}$/.test(order.transaction_id)
  )
    issues.add('The payment reference is missing or invalid.');
  if (!order.line_items.length || total.lte(0))
    issues.add('A positive sale with merchandise is required.');

  const facts = {
    orderId: String(order.id),
    number: order.number,
    date,
    currency: order.currency,
    total: total.toNumber(),
    tax: tax.toNumber(),
    refundTotal: credits.refundTotal.toNumber(),
    method: order.payment_method,
    transactionId: order.transaction_id,
    lines,
    taxRates,
  };
  // Opting into contact reads must not change the evidence for existing sales and refunds.
  const { billing, shipping: shippingAddress, ...source } = order;
  const customer = wooOrderCustomer({
    customer_id: order.customer_id,
    billing,
    shipping: shippingAddress,
  });
  const orderHash = fingerprint(source);
  return {
    ...facts,
    [orderCustomer]: customer,
    // Registered IDs are already part of the source. Bind guest approvals to their billing email.
    guestHash:
      !customer?.externalId && customer?.details?.email
        ? fingerprint(orderHash, customer.details.email.toLowerCase())
        : undefined,
    [wooProductLines]: order.line_items,
    productIds: order.line_items.map(
      /**
       * Merchandise comes first in the snapshot, including custom lines with no catalog identity.
       */
      (line) =>
        line.product_id ? String(line.variation_id || line.product_id) : null,
    ),
    refunds: credits.refunds,
    orderHash,
    sourceStatus: order.status,
    issues: [...issues],
    timezone,
    // Only a manually selected reporting period limits the payment date.
    outsideWindow:
      !!window &&
      (moneyDate.valueOf() < window.from.getTime() ||
        moneyDate.valueOf() >= window.to.getTime()),
    sourceHash: credits.evidence.length
      ? fingerprint(source, credits.evidence)
      : orderHash,
    // Match the pre-refund fingerprint stored with previously approved invoices.
    financialHash: fingerprint(
      { ...facts, refundTotal: 0 },
      order.customer_id,
      order.date_paid_gmt,
      [],
    ),
  };
}
