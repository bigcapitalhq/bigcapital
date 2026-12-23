import { createHash } from 'node:crypto';
import { bignumber, type BigNumber } from 'mathjs';
import * as moment from 'moment-timezone';
import { BadGatewayException, BadRequestException } from '@nestjs/common';
import {
  ChannelLineDto,
  ChannelMappingsDto,
  ChannelPreviewDto,
  ChannelRecordDto,
} from './SalesChannel.dto';
import { canPostChannelLine, ChannelSale } from './ChannelPosting.service';
import { currencyDecimals, ledgerDecimals } from './ChannelMoney';
import { paymentReference } from './ChannelPayments';
import type { WooOrder, WooRefund } from './providers/woocommerce';

export interface ChannelContext {
  currency: string;
  timezone: string;
  invoiceTaxDecimals?: number;
  mappings?: ChannelMappingsDto;
  rates: Map<number, number>;
  mappingIssues: string[];
}

export interface OrderSnapshot
  extends Omit<ChannelRecordDto, 'id' | 'revision' | 'status'> {
  sourceHash: string;
  timezone: string;
  outsideWindow: boolean;
  financialHash: string;
  taxRates: Record<string, number>;
}

/** Fingerprints selected source fields and settings without retaining the Woo response. */
export function fingerprint(...values: unknown[]): string {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

/** Converts an inclusive UTC calendar selection to a bounded, half-open scan. */
export function previewWindow({ fromDate, toDate }: ChannelPreviewDto) {
  const from = new Date(fromDate + 'T00:00:00Z');
  const to = new Date(toDate + 'T00:00:00Z');
  to.setUTCDate(to.getUTCDate() + 1);
  const days = (to.getTime() - from.getTime()) / 86400000;
  if (!Number.isInteger(days) || days < 1 || days > 31) {
    throw new BadRequestException('Select a date range of one to 31 days.');
  }
  return { from, to };
}

/** Reduces the provider order to accounting facts and conditions that require review. */
export function snapshotOrder(
  order: WooOrder,
  refunds: WooRefund[],
  timezone: string,
  window: ReturnType<typeof previewWindow>,
): OrderSnapshot {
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

  /** Checks the original decimal string before any conversion to native numbers. */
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

  /** Maps Woo's post-discount amounts and separately checks each line's tax identity. */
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

  const refunded = new Map<number, BigNumber>();
  for (const entry of order.refunds)
    refunded.set(entry.id, amount(entry.total.replace(/^-/, '')));
  for (const entry of refunds)
    refunded.set(entry.id, amount(entry.amount).abs());
  let refundTotal = bignumber(0);
  for (const value of refunded.values()) refundTotal = refundTotal.plus(value);
  if (refunded.size || order.status === 'refunded')
    issues.add(
      'Refund detected. Review the original sale and record the credit and cash return separately.',
    );
  if (!['processing', 'completed'].includes(order.status))
    issues.add('The order is not processing or completed.');
  if (!order.date_paid_gmt) issues.add('Waiting for payment confirmation.');
  const cashOnDelivery = order.payment_method === 'cod';
  if (cashOnDelivery && order.status !== 'completed')
    issues.add(
      'Cash on delivery requires a completed order. Verify collection in WooCommerce and refresh the preview.',
    );
  if (!cashOnDelivery && order.payment_method !== 'woocommerce_payments')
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
    refundTotal: refundTotal.toNumber(),
    method: order.payment_method,
    transactionId: order.transaction_id,
    lines,
    taxRates,
  };
  return {
    ...facts,
    sourceStatus: order.status,
    issues: [...issues],
    timezone,
    outsideWindow:
      moneyDate.valueOf() < window.from.getTime() ||
      moneyDate.valueOf() >= window.to.getTime(),
    sourceHash: fingerprint(order),
    financialHash: fingerprint(
      facts,
      order.customer_id,
      order.date_paid_gmt,
      order.refunds,
    ),
  };
}

/** Builds the same proposal for the register and the final locked approval. */
export function planOrder(
  order: OrderSnapshot,
  context: ChannelContext,
  reference: string,
) {
  const { mappings, rates, currency } = context;
  const precision = currencyDecimals(order.currency);
  const taxDecimals = bignumber(order.tax).decimalPlaces();
  const issues = new Set([...order.issues, ...context.mappingIssues]);
  if (order.timezone !== context.timezone)
    issues.add('The organization timezone changed. Refresh the preview.');
  if (order.outsideWindow)
    issues.add(
      'The payment falls outside the selected date range. Review the original period.',
    );
  if (order.currency !== currency)
    issues.add('The order currency differs from the base currency.');
  else if (
    context.invoiceTaxDecimals !== undefined &&
    taxDecimals > context.invoiceTaxDecimals &&
    taxDecimals <= ledgerDecimals
  )
    issues.add(
      'This order needs three decimal places for tax. Apply the invoice tax precision migration to this workspace before posting.',
    );
  if (!mappings?.confirmNonInventory)
    issues.add('Confirm non-inventory sales in the channel mappings.');
  const gateway = mappings?.gateways.find(
    /** Select the account assigned to this exact payment method. */
    (entry) => entry.method === order.method,
  );
  if (!gateway)
    issues.add(
      order.method === 'cod'
        ? 'Map cash on delivery to a cash or bank account.'
        : 'Map the payment method to a clearing account.',
    );
  const lines: ChannelSale['lines'] = [];
  for (const line of order.lines) {
    const mapping = mappings?.taxes.find(
      /** Match the store rate ID independently of the rate name. */
      (entry) => entry.rateId === line.rateId,
    );
    const taxRateId = mapping?.taxRateId;
    const rate = rates.get(taxRateId);
    if (line.rateId && (!mapping || rate !== order.taxRates[line.rateId])) {
      issues.add(
        'Map WooCommerce tax rate ' +
          line.rateId +
          ' to an active rate with the same percentage.',
      );
    }
    const incomeAccountId =
      line.kind === 'shipping'
        ? mappings?.shippingAccountId
        : line.kind === 'fee'
          ? mappings?.feeAccountId
          : mappings?.salesAccountId;
    const entry = {
      description: line.description,
      quantity: line.quantity,
      amount: line.amount,
      tax: line.tax,
      taxRateId,
      incomeAccountId,
    };
    if (
      (!line.rateId || mapping) &&
      !canPostChannelLine(entry, precision, rate)
    ) {
      issues.add(
        'A line cannot be reproduced at the native quantity, price or tax precision.',
      );
    }
    lines.push(entry);
  }
  const sale: ChannelSale = {
    customerId: mappings?.customerId,
    branchId: mappings?.branchId,
    clearingAccountId: gateway?.clearingAccountId,
    method: order.method,
    currency,
    date: order.date,
    reference,
    transactionId: paymentReference(order, reference),
    total: order.total,
    lines,
  };
  return { sale, issues: [...issues] };
}
