import type {
  ExtractedBankStatement,
  ExtractedBankStatementRow,
} from './BankStatementExtraction.types';
import { normalizeBankStatement } from './BankStatementNormalizer';

/** Builds one extracted row with a single default date and no amount columns. */
function row(
  fields: Partial<ExtractedBankStatementRow>,
): ExtractedBankStatementRow {
  return {
    date: '2026-12-01',
    description: ' Transfer ',
    referenceNo: ' 001 ',
    deposit: null,
    withdrawal: null,
    credit: null,
    debit: null,
    amount: null,
    balance: null,
    ...fields,
  };
}

/** Builds a statement without any implicit date or number format hints. */
function statement(
  ...transactions: ExtractedBankStatementRow[]
): ExtractedBankStatement {
  return {
    bankName: null,
    currency: null,
    statementStartDate: null,
    statementEndDate: null,
    openingBalance: null,
    closingBalance: null,
    transactions,
  };
}

/** Exercises the same normalization path for every supported statement layout. */
describe('normalizeBankStatement', () => {
  /** Verify that review values can change independently of the raw evidence. */
  it('preserves source rows in order and normalizes statement fields', () => {
    const first = row({ deposit: '11.35', balance: '1,011.35' });
    const second = row({ withdrawal: '10', balance: '1,001.35' });
    const result = normalizeBankStatement({
      ...statement(first, second),
      bankName: ' Example Bank ',
      currency: ' usd ',
      statementStartDate: '2026-12-01',
      statementEndDate: '2026-12-31',
      openingBalance: '1,000.00',
      closingBalance: '1,001.35',
    });

    expect(result).toMatchObject({
      bankName: 'Example Bank',
      currencyCode: 'USD',
      statementStartDate: '2026-12-01',
      statementEndDate: '2026-12-31',
      openingBalance: 1000,
      closingBalance: 1001.35,
      transactions: [
        {
          date: '2026-12-01',
          description: 'Transfer',
          referenceNo: '001',
          amount: 11.35,
          balance: 1011.35,
          issues: [],
          rawData: first,
        },
        { amount: -10, balance: 1001.35, issues: [], rawData: second },
      ],
    });
    expect(first.description).toBe(' Transfer ');
  });

  /** Cover each direction and the supported grouping conventions. */
  it.each([
    [{ deposit: '1,234.56', withdrawal: '0.00' }, 1234.56],
    [{ withdrawal: '1.234,56' }, -1234.56],
    [{ credit: '45,50', debit: '' }, 45.5],
    [{ debit: '−10.50' }, -10.5],
    [{ amount: '+1\u202f234,50' }, 1234.5],
    [{ amount: '(1,234.567)' }, -1234.567],
    [{ amount: '0.125' }, 0.125],
    [{ amount: '-1234,567' }, -1234.567],
    [{ amount: '1,234,567' }, 1234567],
    [{ amount: '(£1,234.56)' }, -1234.56],
  ] as const)('normalizes %j to %s', (fields, expected) => {
    const [transaction] = normalizeBankStatement(
      statement(row(fields)),
    ).transactions;
    expect(transaction).toMatchObject({ amount: expected, issues: [] });
  });

  /** Prevent a malformed or contradictory amount from becoming a feed value. */
  it.each([
    [{}, 'MISSING_AMOUNT'],
    [{ amount: '0.00' }, 'ZERO_AMOUNT'],
    [{ amount: '1,234' }, 'INVALID_AMOUNT'],
    [{ amount: '12.345' }, 'INVALID_AMOUNT'],
    [{ amount: '12,34.50' }, 'INVALID_AMOUNT'],
    [{ amount: '1.2345' }, 'INVALID_AMOUNT'],
    [{ amount: '10000000000' }, 'INVALID_AMOUNT'],
    [{ amount: '(-5.00)' }, 'INVALID_AMOUNT'],
    [{ debit: '10', credit: '1O' }, 'INVALID_AMOUNT'],
    [{ deposit: '-1.50' }, 'CONFLICTING_AMOUNTS'],
    [{ debit: '+1.50' }, 'CONFLICTING_AMOUNTS'],
    [{ deposit: '50', withdrawal: '1' }, 'CONFLICTING_AMOUNTS'],
    [{ amount: '50', debit: '50' }, 'CONFLICTING_AMOUNTS'],
  ] as const)('flags %j as %s for review', (fields, issue) => {
    const source = row(fields);
    const [transaction] = normalizeBankStatement(
      statement(source),
    ).transactions;
    expect(transaction).toMatchObject({
      amount: null,
      issues: [issue],
      rawData: source,
    });
  });

  /** Use an unambiguous period boundary to interpret local dates. */
  it.each([
    ['31/03/2026', '2026-02-03'],
    ['03/31/2026', '2026-03-02'],
  ])('uses %s to resolve the statement date order', (end, expected) => {
    const result = normalizeBankStatement({
      ...statement(row({ date: '03/02/2026', amount: '1' })),
      statementEndDate: end,
    });
    expect(result.transactions[0]).toMatchObject({
      date: expected,
      issues: [],
    });
  });

  /** A year-first date supplies no evidence about day and month order. */
  it('leaves ambiguous dates for review without a date order hint', () => {
    const result = normalizeBankStatement(
      statement(
        row({ date: '2024-02-29', amount: '10' }),
        row({ date: '02/03/2024', amount: '1' }),
      ),
    );
    expect(result.transactions).toMatchObject([
      { date: '2024-02-29', issues: [] },
      { date: null, issues: ['AMBIGUOUS_DATE'] },
    ]);
  });

  /** Resolve either numeric order and named months against the printed period alone. */
  it.each([
    ['01/04', '2026-01-04'],
    ['4/1', '2026-01-04'],
    ['01.01', '2026-01-01'],
    ['31-01', '2026-01-31'],
    [' Jan 9 ', '2026-01-09'],
    ['10 January', '2026-01-10'],
    ['11-JAN', '2026-01-11'],
    ['JAN12', '2026-01-12'],
    ['13JAN', '2026-01-13'],
  ])(
    'fills in the missing year for %s and preserves the printed cell',
    /** Compare the normalized date with the untouched source value. */
    (date, expected) => {
      const result = normalizeBankStatement({
        ...statement(row({ date, deposit: '1' })),
        statementStartDate: '2026-01-01',
        statementEndDate: '2026-01-31',
      });
      expect(result.transactions[0]).toMatchObject({
        date: expected,
        rawData: { date },
        issues: [],
      });
    },
  );

  /** Use calendar membership, including both endpoints, even when the newest row comes first. */
  it('assigns December and January to different years across New Year', () => {
    const result = normalizeBankStatement({
      ...statement(
        row({ date: 'Jan 14', amount: '10' }),
        row({ date: '01/02', amount: '-4' }),
        row({ date: '12/31', amount: '3' }),
        row({ date: '15 Dec', amount: '5' }),
        row({ date: '2024-12-30', amount: '1' }),
      ),
      statementStartDate: 'December 15, 2025',
      statementEndDate: 'January 14, 2026',
    });
    expect(result.transactions).toMatchObject([
      { date: '2026-01-14', issues: [] },
      { date: '2026-01-02', issues: [] },
      { date: '2025-12-31', issues: [] },
      { date: '2025-12-15', issues: [] },
      { date: '2024-12-30', issues: [] },
    ]);
  });

  /** Use consistent date evidence even when both day/month orders would fit. */
  it.each([
    ['01/01/2026', '31/03/2026', [], '2026-03-02'],
    ['01/01/2026', '03/31/2026', [], '2026-02-03'],
    ['2026-01-01', '2026-03-31', ['28/02'], '2026-03-02'],
    ['2026-01-01', '2026-03-31', ['02/28'], '2026-02-03'],
    ['2026-01-01', '2026-03-31', ['28/02', '02/28'], null],
    ['2026-01-01', '2026-03-31', ['31/12'], null],
    ['2026-01-01', '2026-03-31', ['29/02'], null],
    ['2026-01-01', '2026-03-31', ['28/02', '12/31'], '2026-03-02'],
    ['2026-01-01', '2026-03-31', [], null],
  ] as const)(
    'resolves 02/03 within %s to %s using hints %j',
    /** Leave both plausible dates unresolved if the document gives conflicting evidence. */
    (start, end, hints, expected) => {
      const result = normalizeBankStatement({
        ...statement(
          row({ date: '02/03', amount: '1' }),
          ...hints.map(
            /** Supply evidence later in the same statement. */
            (date) => row({ date, amount: '2' }),
          ),
        ),
        statementStartDate: start,
        statementEndDate: end,
      });
      expect(result.transactions[0]).toMatchObject({
        date: expected,
        issues: expected ? [] : ['AMBIGUOUS_DATE'],
      });
    },
  );

  /** Validate leap days against actual years, including interior years of a longer period. */
  it('resolves a unique leap day even when neither endpoint is in a leap year', () => {
    const result = normalizeBankStatement({
      ...statement(
        row({ date: 'Feb 29', amount: '1' }),
        row({ date: '29/02', amount: '2' }),
      ),
      statementStartDate: '2023-12-01',
      statementEndDate: '2025-01-31',
    });
    expect(result.transactions).toMatchObject([
      { date: '2024-02-29', issues: [] },
      { date: '2024-02-29', issues: [] },
    ]);
  });

  /** Keep incomplete, ambiguous and impossible dates out of the feed until reviewed. */
  it.each([
    ['Jan 5', null, null, 'AMBIGUOUS_DATE'],
    ['Jan 5', null, '2026-01-31', 'AMBIGUOUS_DATE'],
    ['Jan 5', '2026-01-01', null, 'AMBIGUOUS_DATE'],
    ['Jan 5', '2026-01-31', '2026-01-01', 'AMBIGUOUS_DATE'],
    ['Jan 5', '01/02/2026', '2026-02-28', 'AMBIGUOUS_DATE'],
    ['Jan 5', '2025-01-05', '2026-01-05', 'AMBIGUOUS_DATE'],
    ['Feb 29', '2025-02-01', '2025-03-31', 'INVALID_DATE'],
    ['31/04', '2026-04-01', '2026-04-30', 'INVALID_DATE'],
    ['Dec 14', '2025-12-15', '2026-01-14', 'INVALID_DATE'],
    ['Jan 15', '2025-12-15', '2026-01-14', 'INVALID_DATE'],
    ['01/05/26', '2026-01-01', '2026-01-31', 'INVALID_DATE'],
    [null, '2026-01-01', '2026-01-31', 'MISSING_DATE'],
  ])('flags %s for the period %s to %s', (date, start, end, issue) => {
    const result = normalizeBankStatement({
      ...statement(row({ date, amount: '1' })),
      statementStartDate: start,
      statementEndDate: end,
    });
    expect(result.transactions[0]).toMatchObject({
      date: null,
      rawData: { date },
      issues: [issue],
    });
  });

  /** Month names identify the calendar date without requiring a locale guess. */
  it.each(['9 Jan 2026', '09-JAN-2026', 'January 9, 2026'])(
    'reads the full date %s',
    /** Verify that English month names produce calendar dates without time offsets. */
    (date) => {
      const result = normalizeBankStatement(
        statement(row({ date, amount: '1' })),
      );
      expect(result.transactions[0]).toMatchObject({
        date: '2026-01-09',
        issues: [],
      });
    },
  );

  /** Conflicting date conventions must leave ambiguous rows unresolved. */
  it('retains unresolved rows and reports each problem independently', () => {
    const result = normalizeBankStatement(
      statement(
        row({ date: '12/31/2026', amount: '1' }),
        row({ date: '31/12/2026', amount: '1' }),
        row({ date: '01/02/2026', amount: '1' }),
        row({ date: '2026-02-29', amount: '1' }),
        row({ date: null, balance: 'unknown' }),
      ),
    );
    expect(result.transactions).toMatchObject([
      { date: '2026-12-31', issues: [] },
      { date: '2026-12-31', issues: [] },
      { date: null, issues: ['AMBIGUOUS_DATE'] },
      { date: null, issues: ['INVALID_DATE'] },
      {
        date: null,
        amount: null,
        balance: null,
        issues: ['MISSING_DATE', 'MISSING_AMOUNT', 'INVALID_BALANCE'],
      },
    ]);
  });
});
