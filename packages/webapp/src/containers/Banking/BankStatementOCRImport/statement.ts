import { get, memoize } from 'lodash';
import intl from 'react-intl-universal';
import type {
  Account,
  BankStatementDraftRowDto,
  BankStatementDraftRowsDto,
} from '@bigcapital/sdk-ts';

export type StatementAccount = Pick<Account, 'id' | 'name' | 'currencyCode'>;

/** Resolve the statement wizard's labels in the current dashboard language. */
export function t(key: string, params?: Record<string, string | number>) {
  return (
    intl.get('banking.statement.' + key, params) ||
    intl.get('banking.statement.unknown_issue')
  );
}

/** Read HTTP status codes from either JSON or binary SDK failures. */
export function errorStatus(error: unknown) {
  return error && typeof error === 'object' && 'status' in error
    ? error.status
    : undefined;
}

/** Explain recoverable errors without leaking provider messages or transaction data. */
export function errorMessage(error: unknown, fallback = 'problem') {
  switch (errorStatus(error)) {
    case 403:
      return t('forbidden');
    case 404:
      return t('unavailable');
    case 409:
      return t('stale');
    case 413:
      return t('large');
    case 422: {
      const errors: unknown = get(error, 'data.errors');
      return t(
        Array.isArray(errors) &&
          errors.includes('INVALID_DUPLICATE_CONFIRMATION')
          ? 'INVALID_DUPLICATE_CONFIRMATION'
          : 'rejected',
      );
    }
    case 503:
      return t('disabled');
    default:
      return t(fallback);
  }
}

const formatters = memoize(
  /** Reuse the dashboard locale's formatters across all visible statement rows. */
  (locale?: string) => {
    const amount = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    });
    const decimal = amount.formatToParts(0).find(
      /** Take the separator from the same format used to display the value. */
      (part) => part.type === 'decimal',
    )?.value;
    return {
      amount,
      decimal: decimal ?? '.',
      date: new Intl.DateTimeFormat(locale, { timeZone: 'UTC' }),
    };
  },
);

/** Format account amounts without losing the third decimal allowed by the feed. */
export function formatAmount(value: number) {
  return formatters(intl.getInitOptions().currentLocale).amount.format(value);
}

/** Keep editable amounts free of grouping separators and trailing zeroes. */
export function formatAmountInput(value: number) {
  const { decimal } = formatters(intl.getInitOptions().currentLocale);
  return String(value).replace('.', decimal);
}

/** Normalize the local decimal mark and Arabic digits before validation and saving. */
export function normalizeAmountInput(value: string) {
  const { decimal } = formatters(intl.getInitOptions().currentLocale);
  return value
    .replace(decimal, '.')
    .replace('٫', '.')
    .replace(
      /[٠-٩]/g,
      /** Convert Arabic-Indic digits without accepting grouping separators. */
      (digit) => String(digit.charCodeAt(0) - '٠'.charCodeAt(0)),
    );
}

/** Display a normalized calendar date without moving it across time zones. */
export function formatStatementDate(value: string) {
  const date = Date.parse(value);
  if (!Number.isFinite(date)) return value;
  return formatters(intl.getInitOptions().currentLocale).date.format(date);
}

/** Detect duplicates that still have an overlong reference even when skipped by the server. */
export function rowErrors(row: BankStatementDraftRowDto) {
  if (row.isDuplicate && row.referenceNo && [...row.referenceNo].length > 255)
    return ['REFERENCE_TOO_LONG'];
  return row.validationErrors;
}

/** Combine server selection totals with only the verified repeats that are still eligible. */
export function getSelection(
  review: BankStatementDraftRowsDto,
  confirmed: ReadonlySet<number>,
) {
  const { summary, rows } = review;
  const duplicateIds: number[] = [];
  let deposits = Math.round(summary.totalDeposits * 1000);
  let withdrawals = Math.round(summary.totalWithdrawals * 1000);
  const errors = new Set(summary.errors);
  for (const row of rows) {
    if (!row.isDuplicate || row.isExcluded || !confirmed.has(row.id)) continue;
    duplicateIds.push(row.id);
    if (rowErrors(row).length) errors.add('INVALID_ROWS');
    const amount = Math.round((row.amount ?? 0) * 1000);
    if (amount > 0) deposits += amount;
    else withdrawals -= amount;
  }
  if (duplicateIds.length) errors.delete('NO_SELECTED_ROWS');
  return {
    duplicateIds,
    count: summary.selectedCount + duplicateIds.length,
    skipped: summary.skippedCount - duplicateIds.length,
    deposits: deposits / 1000,
    withdrawals: withdrawals / 1000,
    net: (deposits - withdrawals) / 1000,
    errors: [...errors],
  };
}
export type StatementSelection = ReturnType<typeof getSelection>;
