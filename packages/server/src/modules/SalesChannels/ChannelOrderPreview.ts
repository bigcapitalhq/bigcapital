import type { ChannelRules } from './ChannelConnector';
import type { CreateCustomerDto } from '../Customers/dtos/CreateCustomer.dto';
import type { ContactAddressDto } from '../Customers/dtos/ContactAddress.dto';
import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { bignumber } from 'mathjs';
import type {
  ChannelMappingsDto,
  ChannelPreviewDto,
  ChannelRecordDto,
  ChannelRefundDto,
} from './SalesChannel.dto';
import { canPostChannelLine, ChannelSale } from './ChannelPosting.service';
import { currencyDecimals, ledgerDecimals } from './ChannelMoney';
import { paymentReference } from './ChannelPayments';

export interface ChannelContext {
  rules: ChannelRules;
  currency: string;
  timezone: string;
  invoiceTaxDecimals?: number;
  mappings?: ChannelMappingsDto;
  rates: Map<number, number>;
  mappingIssues: string[];
}

/** Provider allocations point at the original sale lines, never at current account mappings. */
export interface ChannelRefund
  extends Omit<ChannelRefundDto, 'creditNoteId' | 'refundPaymentId'> {
  lines: { lineIndex: number; amount: number; tax: number }[];
}

/** Keep the buyer's personal details transient when serializing order evidence. */
export const orderCustomer = Symbol('orderCustomer');

export interface ChannelCustomer {
  externalId?: string;
  details?: ContactAddressDto &
    Pick<
      CreateCustomerDto,
      | 'customerType'
      | 'displayName'
      | 'firstName'
      | 'lastName'
      | 'companyName'
      | 'email'
      | 'workPhone'
    >;
}

export interface OrderSnapshot
  extends Omit<ChannelRecordDto, 'id' | 'revision' | 'status' | 'refunds'> {
  [orderCustomer]?: ChannelCustomer;
  refunds?: ChannelRefund[];
  orderHash?: string;
  guestHash?: string;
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
    issues.add('The organization timezone changed. Sync orders again.');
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
      const label = line.rateId;
      issues.add(
        'Map ' +
          context.rules.name +
          ' tax rate ' +
          label +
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
    customerId: order.customerId ?? mappings?.customerId,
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
