import * as A from 'fp-ts/Array';
import { pipe } from 'fp-ts/function';
import * as moment from 'moment';
import { I18nContext } from 'nestjs-i18n';
import { raw } from 'objection';
import type { ExpenseDetailsColumnKey } from '../../common/constants/tableColumnKeys';
import type { ExpenseEntry } from './ExpenseDetails.types';
import type { ExpenseDetailsEntryDto } from './ExpenseDetailsResponse.dto';
import { EXPENSE_COLUMNS } from './_constants';

/**
 * Use the banking subtype when available and the source type otherwise.
 */
export const expenseTransactionType = () =>
  raw(
    "CASE WHEN ?? = ? THEN COALESCE(NULLIF(??, ''), ??) ELSE ?? END",
    'entry.referenceType',
    'CashflowTransaction',
    'entry.transactionType',
    'entry.referenceType',
    'entry.referenceType',
  );

/**
 * Convert a ledger entry to a signed expense in the organization's base currency.
 */
export const toExpenseEntry = (
  entry: ExpenseEntry,
): ExpenseDetailsEntryDto => ({
  id: entry.id,
  referenceType: entry.referenceType,
  referenceId: entry.referenceId,
  date: moment(entry.date).locale('en').format('YYYY-MM-DD'),
  transactionType: entry.transactionType,
  transactionNumber: entry.transactionNumber || null,
  referenceNumber: entry.referenceNumber || null,
  category: entry.category,
  paidThrough: entry.paidThrough,
  amount: Number(entry.debit ?? 0) - Number(entry.credit ?? 0),
});

/**
 * Format a report date in the requested language.
 */
export const formatExpenseDate = (date: string, format: string) =>
  moment(date)
    .locale(I18nContext.current()?.lang === 'ar' ? 'ar-ly' : 'en')
    .format(format);

/**
 * Align values with the report columns and leave missing cells blank.
 */
export const expenseCells = (
  values: Partial<Record<ExpenseDetailsColumnKey, string>>,
) => EXPENSE_COLUMNS.map((key) => ({ key, value: values[key] ?? '' }));

/**
 * Sum thousandths at the ledger's DECIMAL(13, 3) precision before display rounding.
 */
export const sumExpenseAmounts = (
  entries: ExpenseDetailsEntryDto[],
): number => {
  const ledgerScale = 1_000;
  const total = pipe(
    entries,
    A.reduce(0, (sum, entry) => sum + Math.round(entry.amount * ledgerScale)),
  );
  return total / ledgerScale;
};
