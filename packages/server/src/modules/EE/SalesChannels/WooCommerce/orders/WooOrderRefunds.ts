import { bignumber, type BigNumber } from 'mathjs';
import * as moment from 'moment-timezone';
import type { ChannelRefund } from '@/modules/SalesChannels/ChannelOrderPreview';
import type { ChannelLineDto } from '@/modules/SalesChannels/SalesChannel.dto';
import { ledgerDecimals } from '@/modules/SalesChannels/ChannelMoney';
import type { WooOrder, WooRefund } from '../types/WooCommerce.types';

type Line<T extends WooOrder | WooRefund> =
  | T['line_items'][number]
  | T['shipping_lines'][number]
  | T['fee_lines'][number];

/**
 * Preserves the exact product, shipping and fee order used for the invoice.
 */
function items<T extends WooOrder | WooRefund>(source: T): Line<T>[] {
  return [
    ...source.line_items,
    ...(source.shipping_lines ?? []),
    ...(source.fee_lines ?? []),
  ];
}

/**
 * Identifies a product variant, shipping method or fee independently of the copied item ID.
 */
function itemKey(item: Line<WooOrder>) {
  if ('product_id' in item)
    return 'product/' + item.product_id + '/' + item.variation_id;
  if ('method_id' in item) return 'shipping/' + item.method_id;
  if ('name' in item) return 'fee/' + item.name;
}

/**
 * Matches copied refund items by their original Woo item ID or a unique product, shipping method or fee.
 */
function originalIndex(line: Line<WooRefund>, originals: Line<WooOrder>[]) {
  const metadata = line.meta_data ?? [];
  if (metadata.length > 1) return -1;
  const id = metadata[0]?.value;
  const key = itemKey(line);
  let match = -1;
  for (const [index, item] of originals.entries()) {
    if (metadata.length && id !== item.id && id !== String(item.id)) continue;
    if (!key || key !== itemKey(item)) continue;
    if (match !== -1) return -1;
    match = index;
  }
  return match;
}

/**
 * Cross-checks the provider's tax summary whenever it supplies one.
 */
function taxesMatch(
  entry: WooRefund,
  refund: ChannelRefund,
  lines: ChannelLineDto[],
) {
  if (!entry.tax_lines?.length) return true;
  const totals = new Map<string, BigNumber>();
  for (const allocation of refund.lines) {
    if (!allocation.tax) continue;
    const key = lines[allocation.lineIndex].rateId;
    totals.set(key, (totals.get(key) ?? bignumber(0)).plus(allocation.tax));
  }
  for (const row of entry.tax_lines) {
    const key = String(row.rate_id);
    const value = bignumber(row.tax_total).plus(row.shipping_tax_total);
    if (row.compound || !value.negated().eq(totals.get(key) ?? 0)) return false;
    totals.delete(key);
  }
  return !totals.size;
}

/**
 * Reconciles the refund summary, item credits and independent evidence of a cash return.
 */
export function orderRefunds(
  order: WooOrder,
  details: WooRefund[],
  lines: ChannelLineDto[],
  timezone: string,
  amount: (value: string) => BigNumber,
  issues: Set<string>,
) {
  const totals = new Map<number, BigNumber>();
  const records = new Map<number, WooRefund>();
  const refunds: ChannelRefund[] = [];
  for (const entry of order.refunds) {
    const value = amount(entry.total.replace(/^-/, ''));
    if (totals.has(entry.id) && !totals.get(entry.id).eq(value))
      issues.add('Refund summaries disagree. Sync the order again.');
    totals.set(entry.id, value);
  }
  for (const entry of details) {
    const value = amount(entry.amount);
    if (
      entry.parent_id !== order.id ||
      (totals.has(entry.id) && !totals.get(entry.id).eq(value)) ||
      (records.has(entry.id) &&
        JSON.stringify(records.get(entry.id)) !== JSON.stringify(entry))
    ) {
      issues.add('Refund details disagree. Sync the order again.');
      continue;
    }
    totals.set(entry.id, value);
    records.set(entry.id, entry);
  }
  let refundTotal = bignumber(0);
  for (const value of totals.values()) refundTotal = refundTotal.plus(value);
  if (records.size !== totals.size)
    issues.add('Refund details are missing. Sync the order again.');
  if (
    refundTotal.gt(order.total) ||
    (order.status === 'refunded' && !refundTotal.eq(order.total))
  )
    issues.add(
      'Refund amounts do not match the original order. Check WooCommerce.',
    );

  const evidence = [...records.values()].sort(
    /**
     * Apply older credits first even if the store returns the most recent refund first.
     */
    (a, b) =>
      a.date_created_gmt.localeCompare(b.date_created_gmt) || a.id - b.id,
  );
  if (!evidence.length) return { refundTotal, refunds, evidence };
  const originals = items(order);
  const remaining = lines.map(
    /**
     * Track net, tax and quantities independently for successive partial credits.
     */
    (line) => ({
      net: bignumber(line.amount),
      tax: bignumber(line.tax),
      quantity: line.quantity,
    }),
  );

  for (const entry of evidence) {
    const gross = totals.get(entry.id);
    const created = moment.utc(entry.date_created_gmt, moment.ISO_8601, true);
    if (
      !created.isValid() ||
      created.isBefore(
        moment.utc(order.date_paid_gmt || order.date_created_gmt),
      ) ||
      !gross.gt(0)
    ) {
      issues.add(
        'Refund ' +
          entry.id +
          ' needs a valid date after collection and a positive amount.',
      );
      continue;
    }
    const refund: ChannelRefund = {
      id: String(entry.id),
      date: created.tz(timezone).format('YYYY-MM-DD'),
      amount: gross.toNumber(),
      paid: entry.refunded_payment,
      lines: [],
    };
    refunds.push(refund);
    let allocated = bignumber(0);

    /**
     * Deduct a credit once from its original line without changing the gross invoice.
     */
    function credit(
      index: number,
      net: BigNumber,
      tax: BigNumber,
      quantity = 0,
    ) {
      const available = remaining[index];
      if (
        !available ||
        net.gt(available.net) ||
        tax.gt(available.tax) ||
        !Number.isSafeInteger(quantity) ||
        quantity < 0 ||
        quantity > available.quantity
      ) {
        issues.add(
          'Refund ' +
            entry.id +
            ' exceeds an original line or its remaining quantity.',
        );
        return;
      }
      available.net = available.net.minus(net);
      available.tax = available.tax.minus(tax);
      available.quantity -= quantity;
      if (net.isZero() && tax.isZero()) return;
      allocated = allocated.plus(net).plus(tax);
      refund.lines.push({
        lineIndex: index,
        amount: net.toNumber(),
        tax: tax.toNumber(),
      });
    }

    const parts = items(entry);
    if (!parts.length) {
      // A full remaining balance is exact even with mixed taxes and income accounts.
      const kinds = new Set<ChannelLineDto['kind']>();
      let taxable = false;
      let balance = bignumber(0);
      for (const [index, { net, tax }] of remaining.entries()) {
        if (net.isZero() && tax.isZero()) continue;
        balance = balance.plus(net).plus(tax);
        kinds.add(lines[index].kind);
        if (!tax.isZero() || lines[index].rateId) taxable = true;
      }
      if (gross.eq(balance)) {
        for (const [index, { net, tax }] of remaining.entries())
          credit(index, net, tax);
      } else if (!taxable && kinds.size === 1) {
        // Without item allocations a partial credit is unambiguous only for one untaxed income category.
        for (const [index, { net }] of remaining.entries()) {
          if (gross.eq(allocated)) break;
          const rest = gross.minus(allocated);
          credit(index, net.gt(rest) ? rest : net, bignumber(0));
        }
      }
    }
    for (const part of parts) {
      const index = originalIndex(part, originals);
      if (index < 0) {
        issues.add(
          'Refund ' +
            entry.id +
            ' cannot be matched to an original order line.',
        );
        continue;
      }
      const net = amount(bignumber(part.total).negated().toFixed());
      const tax = amount(bignumber(part.total_tax).negated().toFixed());
      const rate = part.taxes[0];
      const original = lines[index];
      const percent = order.tax_lines.find(
        /**
         * Require the same rate as the corresponding invoice line.
         */
        (row) => String(row.rate_id) === original.rateId,
      )?.rate_percent;
      if (
        part.taxes.length > 1 ||
        (!rate && !tax.isZero()) ||
        (rate &&
          (String(rate.id) !== original.rateId ||
            !bignumber(rate.total).negated().eq(tax))) ||
        !net
          .times(percent ?? 0)
          .div(100)
          .toDecimalPlaces(ledgerDecimals)
          .eq(tax)
      ) {
        issues.add(
          'Refund ' + entry.id + ' taxes differ from the original rate.',
        );
      }
      credit(index, net, tax, 'quantity' in part ? -part.quantity : 0);
    }
    if (!allocated.eq(gross) || !taxesMatch(entry, refund, lines))
      issues.add(
        'Refund ' +
          entry.id +
          ' needs a matching breakdown of items, shipping, fees and tax.',
      );
  }
  return { refundTotal, refunds, evidence };
}
