import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { bignumber } from 'mathjs';
import * as moment from 'moment-timezone';
import type {
  ChannelMappingsDto,
  ChannelPreviewDto,
  ChannelRecordDto,
} from './SalesChannel.dto';
import { canPostChannelLine, ChannelSale } from './ChannelPosting.service';
import { currencyDecimals, ledgerDecimals } from './ChannelMoney';
import { paymentReference } from './ChannelPayments';
import type { SalesChannelProvider } from './models/SalesChannel';

export interface ChannelContext {
  provider?: SalesChannelProvider;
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

/** Fingerprints selected source fields and settings without retaining the provider response. */
export function fingerprint(...values: unknown[]): string {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

/** Converts inclusive calendar dates to a bounded half-open scan, keeping Woo windows in UTC. */
export function previewWindow(
  { fromDate, toDate }: ChannelPreviewDto,
  timezone = 'UTC',
) {
  const from = moment.utc(fromDate, 'YYYY-MM-DD', true);
  const to = moment.utc(toDate, 'YYYY-MM-DD', true).add(1, 'day');
  const days = to.diff(from, 'days');
  if (!Number.isInteger(days) || days < 1 || days > 31) {
    throw new BadRequestException('Select a date range of one to 31 days.');
  }
  if (!moment.tz.zone(timezone))
    throw new BadRequestException('Check the organization timezone.');
  // UTC midnight can already be on the opposite side of a local clock change.
  return {
    from: moment.tz(fromDate, 'YYYY-MM-DD', true, timezone).toDate(),
    to: moment
      .tz(to.format('YYYY-MM-DD'), 'YYYY-MM-DD', true, timezone)
      .toDate(),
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
  if (
    context.provider === 'shopify' &&
    (order.method !== 'shopify_payments' ||
      order.sourceStatus !== 'PAID' ||
      !order.transactionId ||
      order.refundTotal !== 0)
  ) {
    issues.add('Confirm a fully paid Shopify Payments order without refunds.');
  }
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
      const label =
        context.provider === 'shopify'
          ? 'Shopify tax rate ' +
            (order.taxLabels?.[line.rateId] ?? line.rateId)
          : 'WooCommerce tax rate ' + line.rateId;
      issues.add(
        'Map ' + label + ' to an active rate with the same percentage.',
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
