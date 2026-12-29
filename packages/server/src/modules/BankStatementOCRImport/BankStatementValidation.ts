import * as moment from 'moment';
import type { NormalizedBankStatement } from './BankStatementExtraction.types';

type Statement = Pick<
  NormalizedBankStatement,
  'currencyCode' | 'openingBalance' | 'closingBalance'
>;

interface FeedTransaction {
  date: string | Date | null;
  amount: number | null;
  description: string | null;
  referenceNo: string | null;
}

interface ReviewRow extends FeedTransaction {
  id: number;
  date: string | null;
  isExcluded: boolean;
  confidence: number | null;
  issues: readonly string[];
}

interface ValidatedRow {
  id: number;
  isDuplicate: boolean;
  duplicateReasons: string[];
  isSelected: boolean;
  validationErrors: string[];
  warnings: string[];
}

const amountIssues = new Set([
  'MISSING_AMOUNT',
  'INVALID_AMOUNT',
  'ZERO_AMOUNT',
  'CONFLICTING_AMOUNTS',
]);

/** Accept only calendar dates that fit a MariaDB DATE column. */
function validDate(date: string | null): boolean {
  if (!date || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return (
    Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date)
  );
}

/** Convert a DECIMAL(13,3) value to exact thousandths before adding any amounts. */
function thousandths(value: number | null): bigint | null {
  if (
    typeof value !== 'number' ||
    !/^-?\d{1,10}(?:\.\d{1,3})?$/.test(String(value))
  ) {
    return null;
  }
  return BigInt(Math.round(value * 1000));
}

/** Preserve digits and punctuation while ignoring case and OCR whitespace differences. */
function normalizedText(text: string | null): string {
  return (text ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Match references when both are present and fall back to descriptions when either is blank. */
class DuplicateIndex {
  private readonly references = new Set<string>();
  private readonly descriptions = new Set<string>();
  private readonly descriptionsWithoutReference = new Set<string>();

  /** Remember each description and whether it can match a later reference-bearing row. */
  add(row: FeedTransaction): void {
    const { reference, description } = this.keys(row);
    this.descriptions.add(description);
    if (reference) this.references.add(reference);
    else this.descriptionsWithoutReference.add(description);
  }

  /** Check all earlier candidates sharing the same date and signed amount. */
  has(row: ReviewRow): boolean {
    const { reference, description } = this.keys(row);
    if (!reference) return this.descriptions.has(description);
    return (
      this.references.has(reference) ||
      this.descriptionsWithoutReference.has(description)
    );
  }

  /** Use the calendar date for older feed records decoded as local-midnight Date values. */
  private keys(row: FeedTransaction) {
    const date =
      row.date instanceof Date
        ? moment(row.date).format('YYYY-MM-DD')
        : row.date;
    const prefix = date + ':' + row.amount + ':';
    const reference = normalizedText(row.referenceNo);
    return {
      reference: reference ? prefix + reference : null,
      description: prefix + normalizedText(row.description),
    };
  }
}

/** Keep unresolved source issues while independently checking the corrected posting fields. */
function validateFields(row: ReviewRow) {
  const errors = new Set(row.issues);
  errors.delete('INVALID_BALANCE');
  const dateIsValid = validDate(row.date);
  if (
    !dateIsValid &&
    !errors.has('AMBIGUOUS_DATE') &&
    !errors.has('INVALID_DATE')
  ) {
    errors.add(row.date ? 'INVALID_DATE' : 'MISSING_DATE');
  }
  const unresolvedAmount = row.issues.some(
    /** The original issue explains why the normalized amount is unavailable. */
    (issue) => amountIssues.has(issue),
  );
  const amount = unresolvedAmount ? null : thousandths(row.amount);
  if (amount === null && !unresolvedAmount) {
    errors.add(row.amount == null ? 'MISSING_AMOUNT' : 'INVALID_AMOUNT');
  }
  if (amount === 0n) errors.add('ZERO_AMOUNT');
  if (row.referenceNo && [...row.referenceNo].length > 255) {
    errors.add('REFERENCE_TOO_LONG');
  }
  return { amount, dateIsValid, validationErrors: [...errors] };
}

/** Flag optional evidence without blocking a reviewed transaction. */
function rowWarnings(row: ReviewRow): string[] {
  const warnings: string[] = [];
  if (row.confidence != null && row.confidence < 0.8)
    warnings.push('LOW_CONFIDENCE');
  if (row.issues.includes('INVALID_BALANCE')) warnings.push('INVALID_BALANCE');
  return warnings;
}

/**
 * Recomputes the review selection, posting totals and full statement discrepancy from the same inputs.
 * @param draft - Statement currency and opening and closing balances.
 * @param rows - Corrected rows in printed order.
 * @param accountCurrency - Currency of the destination account.
 * @param existing - Existing feed transactions for this account.
 * @param confirmedDuplicateRowIds - Duplicate rows explicitly included in this posting.
 */
export function validateStatement(
  draft: Statement,
  rows: readonly ReviewRow[],
  accountCurrency: string,
  existing: readonly FeedTransaction[],
  confirmedDuplicateRowIds: readonly number[] = [],
) {
  const feed = new DuplicateIndex();
  const earlier = new DuplicateIndex();
  for (const transaction of existing) feed.add(transaction);

  const confirmations = new Set(confirmedDuplicateRowIds);
  const validated: ValidatedRow[] = [];
  let selectedCount = 0;
  let duplicateCount = 0;
  let confirmedCount = 0;
  let deposits = 0n;
  let withdrawals = 0n;
  let balance = thousandths(draft.openingBalance);
  const closing = thousandths(draft.closingBalance);

  for (const row of rows) {
    const { amount, dateIsValid, validationErrors } = validateFields(row);
    const duplicateReasons: string[] = [];
    if (amount && dateIsValid) {
      if (feed.has(row)) duplicateReasons.push('EXISTING_TRANSACTION');
      if (earlier.has(row)) duplicateReasons.push('STATEMENT_ROW');
      if (!row.isExcluded) earlier.add(row);
    }
    const isDuplicate = duplicateReasons.length > 0;
    const isSelected =
      !row.isExcluded && (!isDuplicate || confirmations.has(row.id));
    if (isDuplicate) duplicateCount++;

    // Skipped rows still contribute to the printed statement's ending balance.
    if (!amount) balance = null;
    else if (balance !== null) balance += amount;

    if (isSelected) {
      selectedCount++;
      if (isDuplicate) confirmedCount++;
      if (amount && amount > 0n) deposits += amount;
      if (amount && amount < 0n) withdrawals -= amount;
    }
    validated.push({
      id: row.id,
      isSelected,
      isDuplicate,
      duplicateReasons,
      validationErrors: isSelected ? validationErrors : [],
      warnings: rowWarnings(row),
    });
  }

  const balanceDifference =
    balance === null || closing === null
      ? null
      : Number(balance - closing) / 1000;
  const errors: string[] = [];
  const warnings: string[] = [];
  const currency = accountCurrency?.trim().toUpperCase();
  const statementCurrency = draft.currencyCode?.trim().toUpperCase();
  if (!currency) errors.push('MISSING_ACCOUNT_CURRENCY');
  if (!statementCurrency) warnings.push('UNKNOWN_STATEMENT_CURRENCY');
  else if (currency && currency !== statementCurrency)
    errors.push('CURRENCY_MISMATCH');
  if (balanceDifference) warnings.push('BALANCE_MISMATCH');
  if (!selectedCount) errors.push('NO_SELECTED_ROWS');
  if (confirmedCount !== confirmedDuplicateRowIds.length) {
    errors.push('INVALID_DUPLICATE_CONFIRMATION');
  }
  if (
    validated.some(
      /** Only selected rows carry blocking validation errors. */
      (row) => row.validationErrors.length > 0,
    )
  )
    errors.push('INVALID_ROWS');
  return {
    rows: validated,
    summary: {
      totalDeposits: Number(deposits) / 1000,
      totalWithdrawals: Number(withdrawals) / 1000,
      selectedCount,
      skippedCount: rows.length - selectedCount,
      duplicateCount,
      balanceDifference,
      errors,
      warnings,
      canPost: !errors.length,
    },
  };
}
