import * as moment from 'moment';
import type {
  ExtractedBankStatement,
  ExtractedBankStatementRow,
  NormalizedBankStatement,
  NormalizedBankStatementRow,
} from './BankStatementExtraction.types';

type DateOrder = 'dayFirst' | 'monthFirst';
type DateOptions = Record<DateOrder, string | null> & { yearless?: boolean };

interface StatementPeriod {
  start: string | null;
  end: string | null;
  order: DateOrder | null;
}

/** Trims OCR padding while keeping empty cells distinct from zero. */
function text(value: string | null): string | null {
  return value?.trim() || null;
}

/** Accepts real calendar dates without rolling invalid days into the next month. */
function calendarDate(year: string, month: string, day: string): string | null {
  const iso = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso)
    ? iso
    : null;
}

/** Lists valid calendar interpretations before choosing a document-wide date order. */
function dateOptions(value: string | null): DateOptions {
  const raw = text(value) ?? '';
  if (/[a-z]/i.test(raw)) {
    const parsed = moment.utc(
      raw.replace(/,?\s+|-/g, ' '),
      [
        'D MMM YYYY',
        'DD MMM YYYY',
        'D MMMM YYYY',
        'DD MMMM YYYY',
        'MMM D YYYY',
        'MMM DD YYYY',
        'MMMM D YYYY',
        'MMMM DD YYYY',
      ],
      'en',
      true,
    );
    const date = parsed.isValid() ? parsed.format('YYYY-MM-DD') : null;
    return { dayFirst: date, monthFirst: date };
  }
  const iso = /^(\d{4})([-./])(\d{1,2})\2(\d{1,2})$/.exec(raw);
  if (iso) {
    const date = calendarDate(iso[1], iso[3], iso[4]);
    return { dayFirst: date, monthFirst: date };
  }
  const local = /^(\d{1,2})([-./])(\d{1,2})\2(\d{4})$/.exec(raw);
  if (!local) return { dayFirst: null, monthFirst: null };
  return {
    dayFirst: calendarDate(local[4], local[3], local[1]),
    monthFirst: calendarDate(local[4], local[1], local[3]),
  };
}

/** Parse month and day without letting the clock supply an implicit transaction year. */
function transactionDateOptions(value: string | null): DateOptions {
  const raw = text(value) ?? '';
  const numeric = /^(\d{1,2})(?:\s*[-./]\s*|\s+)(\d{1,2})$/.exec(raw);
  // OCR can join adjacent tokens such as 31DEC and JAN02.
  const named = raw
    .replace(/[a-z]+/i, ' $& ')
    .replace(/[-./\s]+/g, ' ')
    .trim();
  const monthDay = /^(?:[a-z]+ \d{1,2}|\d{1,2} [a-z]+)$/i.test(named);
  if (!numeric && !monthDay) return dateOptions(raw);

  // Use a leap year only to validate the month and day, then discard it.
  const options = dateOptions(
    numeric ? `${numeric[1]}/${numeric[2]}/2000` : `${named} 2000`,
  );
  return {
    yearless: true,
    dayFirst: options.dayFirst?.slice(5) ?? null,
    monthFirst: options.monthFirst?.slice(5) ?? null,
  };
}

/** Leaves a date unresolved if both interpretations remain plausible. */
function resolveDate(
  options: DateOptions,
  order: DateOrder | null,
): string | null {
  const { dayFirst, monthFirst } = options;
  if (!dayFirst || !monthFirst || dayFirst === monthFirst) {
    return dayFirst ?? monthFirst;
  }
  return order ? options[order] : null;
}

/** Accept only one distinct calendar date inside the inclusive statement period. */
function resolveTransactionDate(
  options: DateOptions,
  { start, end, order }: StatementPeriod,
): { date: string | null; issue?: 'INVALID_DATE' | 'AMBIGUOUS_DATE' } {
  const invalid = { date: null, issue: 'INVALID_DATE' } as const;
  const ambiguous = { date: null, issue: 'AMBIGUOUS_DATE' } as const;
  if (!options.dayFirst && !options.monthFirst) return invalid;

  const resolved = resolveDate(options, order);
  if (!options.yearless) return resolved ? { date: resolved } : ambiguous;
  if (!start || !end || start > end) return ambiguous;

  const firstYear = Number(start.slice(0, 4));
  const lastYear = Number(end.slice(0, 4));
  if (firstYear < 1000) return ambiguous;
  const choices = resolved
    ? [resolved]
    : [options.dayFirst, options.monthFirst];
  let date: string | null = null;
  for (const choice of choices) {
    if (!choice) continue;
    const [month, day] = choice.split('-');
    for (let year = firstYear; year <= lastYear; year++) {
      const candidate = calendarDate(String(year), month, day);
      if (!candidate || candidate < start || candidate > end) continue;
      if (date && date !== candidate) return ambiguous;
      date = candidate;
    }
  }
  return date ? { date } : invalid;
}

/** Infers the order only when the unambiguous dates agree. */
function statementPeriod(
  start: DateOptions,
  end: DateOptions,
  dates: DateOptions[],
): StatementPeriod {
  /** Resolve both printed boundaries under the same numeric convention. */
  function periodFor(order: DateOrder | null): StatementPeriod {
    return {
      start: resolveDate(start, order),
      end: resolveDate(end, order),
      order,
    };
  }

  const orders = new Set<DateOrder>();
  for (const options of [start, end, ...dates]) {
    if (Boolean(options.dayFirst) === Boolean(options.monthFirst)) continue;
    const order = options.dayFirst ? 'dayFirst' : 'monthFirst';
    // An impossible or out-of-period month/day must not decide other rows' dates.
    if (
      options.yearless &&
      !resolveTransactionDate(options, periodFor(order)).date
    )
      continue;
    orders.add(order);
  }
  return periodFor(orders.size === 1 ? [...orders][0] : null);
}

const DECIMAL_POINT =
  /^(?:\d+|[1-9]\d{0,2}([, '’])\d{3}(?:\1\d{3})*)(?:\.\d{1,3})?$/;
const DECIMAL_COMMA =
  /^(?:\d+|[1-9]\d{0,2}([. '’])\d{3}(?:\1\d{3})*)(?:,\d{1,3})?$/;

/** Parses signed and accounting amounts only when the separators have one meaning. */
function money(value: string | null): number | null {
  const raw = text(value)
    ?.replace(/[\u00a0\u202f]/g, ' ')
    .replace('−', '-');
  if (!raw) return null;
  const accounting = raw.startsWith('(') && raw.endsWith(')');
  const unsigned = accounting
    ? raw.slice(1, -1).trim()
    : raw.replace(/^[+-]/, '').trim();
  const digits = unsigned.replace(/^[$€£¥]\s*/, '');
  const point = DECIMAL_POINT.test(digits);
  const comma = DECIMAL_COMMA.test(digits);
  // A value such as 1,234 could mean 1234 or 1.234.
  if ((!point && !comma) || (point && comma && /[.,]/.test(digits)))
    return null;

  const amount = point
    ? Number(digits.replace(/[, '’]/g, ''))
    : Number(digits.replace(/[. '’]/g, '').replace(',', '.'));
  // The bank feed stores DECIMAL(13,3).
  if (amount >= 10_000_000_000) return null;
  return accounting || raw.startsWith('-') ? -amount : amount;
}

/** Resolves one nonzero source amount, allowing blank or zero opposite columns. */
function transactionAmount(
  row: ExtractedBankStatementRow,
  issues: string[],
): number | null {
  let amount: number | null = null;
  let hasZero = false;
  for (const key of [
    'deposit',
    'withdrawal',
    'credit',
    'debit',
    'amount',
  ] as const) {
    const raw = text(row[key]);
    if (!raw) continue;
    const value = money(raw);
    if (value === null) {
      issues.push('INVALID_AMOUNT');
      return null;
    }
    if (value === 0) {
      hasZero = true;
      continue;
    }
    const outgoing = key === 'debit' || key === 'withdrawal';
    const incoming = key === 'credit' || key === 'deposit';
    if (
      amount !== null ||
      (incoming && value < 0) ||
      (outgoing && raw.startsWith('+'))
    ) {
      issues.push('CONFLICTING_AMOUNTS');
      return null;
    }
    amount = outgoing ? -Math.abs(value) : value;
  }
  if (amount === null) issues.push(hasZero ? 'ZERO_AMOUNT' : 'MISSING_AMOUNT');
  return amount;
}

/** Keeps the original row alongside the normalized values and review issues. */
function normalizeRow(
  row: ExtractedBankStatementRow,
  dates: DateOptions,
  period: StatementPeriod,
): NormalizedBankStatementRow {
  const issues: string[] = [];
  const { date, issue } = resolveTransactionDate(dates, period);
  if (!text(row.date)) issues.push('MISSING_DATE');
  else if (issue) issues.push(issue);
  const amount = transactionAmount(row, issues);
  const balance = money(row.balance);
  if (text(row.balance) && balance === null) issues.push('INVALID_BALANCE');
  return {
    date,
    description: text(row.description),
    referenceNo: text(row.referenceNo),
    amount,
    balance,
    issues,
    rawData: row,
  };
}

/** Normalizes a scanned bank statement for review without dropping or reordering rows. */
export function normalizeBankStatement(
  statement: ExtractedBankStatement,
): NormalizedBankStatement {
  const start = dateOptions(statement.statementStartDate);
  const end = dateOptions(statement.statementEndDate);
  const dates = statement.transactions.map(
    /** Collects date hints before resolving the first row. */
    (row) => transactionDateOptions(row.date),
  );
  const period = statementPeriod(start, end, dates);
  const currency = text(statement.currency)?.toUpperCase();
  return {
    bankName: text(statement.bankName),
    currencyCode: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
    statementStartDate: period.start,
    statementEndDate: period.end,
    openingBalance: money(statement.openingBalance),
    closingBalance: money(statement.closingBalance),
    transactions: statement.transactions.map(
      /** Pairs each source row with its own date interpretations. */
      (row, index) => normalizeRow(row, dates[index], period),
    ),
  };
}
