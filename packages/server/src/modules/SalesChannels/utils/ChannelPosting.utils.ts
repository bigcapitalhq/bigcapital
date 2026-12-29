import { bignumber } from 'mathjs';
import type { ChannelPaymentKind } from '../ChannelConnector';
import { ledgerDecimals } from '../ChannelMoney';

export interface ChannelSale {
  customerId: number;
  branchId?: number;
  clearingAccountId: number;
  paymentKind: ChannelPaymentKind;
  currency: string;
  date: string;
  reference: string;
  transactionId: string;
  total: number;
  lines: {
    itemId?: number;
    description: string;
    quantity: number;
    amount: number;
    tax: number;
    taxRateId?: number;
    incomeAccountId: number;
  }[];
}

/**
 * Requires an amount that fits both the currency and the native balance column.
 */
export function validAmount(value: number, precision: number): boolean {
  return (
    Number.isFinite(value) &&
    Number.isInteger(precision) &&
    value >= 0 &&
    value < 1e10 &&
    bignumber(value).decimalPlaces() <= Math.min(precision, ledgerDecimals)
  );
}

/**
 * Calculates a net unit price at the precision supported by items_entries.rate.
 */
export function unitPrice(line: ChannelSale['lines'][number]) {
  return bignumber(line.amount).div(line.quantity).toDecimalPlaces(5);
}

/**
 * Verifies that native unit prices and taxes reproduce the source line at ledger precision.
 */
export function canPostChannelLine(
  line: ChannelSale['lines'][number],
  precision: number,
  rate?: number,
): boolean {
  if (
    !line.description?.trim() ||
    line.description.length > 255 ||
    !Number.isSafeInteger(line.quantity) ||
    line.quantity <= 0 ||
    line.quantity >= 1e10 ||
    !validAmount(line.amount, precision) ||
    !validAmount(line.tax, precision)
  ) {
    return false;
  }
  const net = unitPrice(line).times(line.quantity);
  if (!net.toDecimalPlaces(ledgerDecimals).eq(line.amount)) return false;
  if (!line.taxRateId) return line.tax === 0;

  return (
    Number.isFinite(rate) &&
    rate >= 0 &&
    net.times(rate).div(100).toDecimalPlaces(ledgerDecimals).eq(line.tax)
  );
}
