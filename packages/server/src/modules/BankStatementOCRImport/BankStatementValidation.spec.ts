import { validateStatement } from './BankStatementValidation';

const draft = { currencyCode: 'USD', openingBalance: 0, closingBalance: null };
const transaction = {
  date: '2026-04-12',
  amount: 17.125,
  description: 'North Market',
  referenceNo: 'Ref 001',
};

/** Creates an included review row with no unresolved extraction issues. */
function row(id: number) {
  return {
    ...transaction,
    id,
    isExcluded: false,
    confidence: null,
    issues: [] as string[],
  };
}

/** Exercise the shared review and posting decisions without a tenant connection. */
describe('validateStatement', () => {
  /** Keep signed thousandths exact even when no descriptions or references were printed. */
  it('totals deposits and positive withdrawals and reconciles a zero opening balance', () => {
    const rows = [0.1, 0.2, -0.001].map(
      /** Leave optional text blank. */
      (amount, id) => ({
        ...row(id + 1),
        amount,
        description: null,
        referenceNo: null,
      }),
    );
    const result = validateStatement(
      { ...draft, closingBalance: 0.299 },
      rows,
      ' usd ',
      [],
    );
    expect(result.summary).toEqual({
      totalDeposits: 0.3,
      totalWithdrawals: 0.001,
      selectedCount: 3,
      skippedCount: 0,
      duplicateCount: 0,
      balanceDifference: 0,
      errors: [],
      warnings: [],
      canPost: true,
    });
  });

  /** Prefer a pair of references and otherwise compare descriptions, including two blank values. */
  it.each([
    [{ referenceNo: ' REF   001 ', description: 'Different' }, true],
    [{ referenceNo: 'Ref 1' }, false],
    [{ referenceNo: null, description: ' NORTH\tMarket ' }, true],
    [{ referenceNo: ' ', description: 'Other' }, false],
    [{ amount: -transaction.amount }, false],
    [{ amount: 17.126 }, false],
    [{ date: '2026-04-13' }, false],
    [{ date: new Date(2026, 3, 12) }, true],
  ] as const)(
    'matches existing transaction fields %j',
    /** Compare the full feed key without rounding values or dropping reference zeroes. */
    (changes, expected) => {
      const result = validateStatement(draft, [row(1)], 'USD', [
        { ...transaction, ...changes },
      ]);
      expect(result.rows[0]).toMatchObject({
        isDuplicate: expected,
        duplicateReasons: expected ? ['EXISTING_TRANSACTION'] : [],
        isSelected: !expected,
      });
    },
  );

  /** Missing references must use the same fallback regardless of which transaction lacks one. */
  it('matches two empty descriptions when only the feed has a reference', () => {
    const result = validateStatement(
      draft,
      [{ ...row(1), referenceNo: null, description: '  ' }],
      'USD',
      [{ ...transaction, description: null }],
    );
    expect(result.rows[0].duplicateReasons).toEqual(['EXISTING_TRANSACTION']);
    expect(result.summary.errors).toEqual(['NO_SELECTED_ROWS']);
    expect(result.summary.canPost).toBe(false);
  });

  /** Skipping a duplicate does not remove the original printed amount from reconciliation. */
  it('matches earlier included rows and counts both duplicate reasons only once', () => {
    const rows = [
      { ...row(1), isExcluded: true },
      row(2),
      { ...row(3), referenceNo: null },
      { ...row(4), amount: -1 },
    ];
    const result = validateStatement(
      { ...draft, closingBalance: 50.375 },
      rows,
      'USD',
      [transaction],
      [3],
    );
    expect(result.rows[1].duplicateReasons).toEqual(['EXISTING_TRANSACTION']);
    expect(result.rows[2]).toMatchObject({
      isSelected: true,
      duplicateReasons: ['EXISTING_TRANSACTION', 'STATEMENT_ROW'],
    });
    expect(result.summary).toMatchObject({
      selectedCount: 2,
      skippedCount: 2,
      totalDeposits: 17.125,
      totalWithdrawals: 1,
      balanceDifference: 0,
      canPost: true,
    });
  });

  /** Validate the original occurrence and skip only the repeated occurrence by default. */
  it('allows explicit confirmation of an otherwise skipped repeated payment', () => {
    const rows = [row(1), row(2)];
    const skipped = validateStatement(draft, rows, 'USD', []);
    expect(skipped.rows[1].duplicateReasons).toEqual(['STATEMENT_ROW']);
    expect(skipped.summary).toMatchObject({
      selectedCount: 1,
      skippedCount: 1,
      duplicateCount: 1,
      totalDeposits: 17.125,
      canPost: true,
    });
    const confirmed = validateStatement(draft, rows, 'USD', [], [2]);
    expect(confirmed.summary).toMatchObject({
      selectedCount: 2,
      skippedCount: 0,
      duplicateCount: 1,
      totalDeposits: 34.25,
      canPost: true,
    });
  });

  /** Reject stale or tampered confirmation IDs even when another row can be posted. */
  it.each([[1], [3], [99], [2, 2]])(
    'rejects confirmations for nonduplicates, exclusions, unknown or repeated IDs %j',
    /** An exclusion takes precedence over every confirmation. */
    (...ids) => {
      const rows = [row(1), row(2), { ...row(3), isExcluded: true }];
      const result = validateStatement(draft, rows, 'USD', [], ids);
      expect(result.summary.errors).toContain('INVALID_DUPLICATE_CONFIRMATION');
      expect(result.summary.canPost).toBe(false);
      expect(result.rows[2].isSelected).toBe(false);
    },
  );

  /** Reject malformed corrected values independently of any OCR issue codes. */
  it.each([
    [{ date: null }, 'MISSING_DATE'],
    [{ date: '2026-02-29' }, 'INVALID_DATE'],
    [{ date: '2026-04-12T00:00:00Z' }, 'INVALID_DATE'],
    [{ date: '0001-01-01' }, 'INVALID_DATE'],
    [{ amount: null }, 'MISSING_AMOUNT'],
    [{ amount: 0 }, 'ZERO_AMOUNT'],
    [{ amount: 1.0001 }, 'INVALID_AMOUNT'],
    [{ amount: 10_000_000_000 }, 'INVALID_AMOUNT'],
    [{ amount: -Infinity }, 'INVALID_AMOUNT'],
    [{ amount: NaN }, 'INVALID_AMOUNT'],
    [{ referenceNo: 'x'.repeat(256) }, 'REFERENCE_TOO_LONG'],
    [{ issues: ['AMBIGUOUS_DATE'] }, 'AMBIGUOUS_DATE'],
    [{ issues: ['CONFLICTING_AMOUNTS'] }, 'CONFLICTING_AMOUNTS'],
  ] as const)(
    'blocks selected rows with %j',
    /** Excluding an unusable row permits the remaining selected rows to post. */
    (changes, code) => {
      const invalid = { ...row(1), ...changes };
      const result = validateStatement(draft, [invalid], 'USD', []);
      expect(result.rows[0].validationErrors).toContain(code);
      expect(result.summary.errors).toContain('INVALID_ROWS');
      expect(result.summary.canPost).toBe(false);
      const skipped = validateStatement(
        draft,
        [{ ...invalid, isExcluded: true }, row(2)],
        'USD',
        [],
      );
      expect(skipped.summary.canPost).toBe(true);
    },
  );

  /** Allow the largest representable expense and a full-length reference. */
  it('accepts valid leap days and boundary values', () => {
    const result = validateStatement(
      draft,
      [
        {
          ...row(1),
          date: '2024-02-29',
          amount: -9999999999.999,
          referenceNo: 'x'.repeat(255),
        },
      ],
      'USD',
      [],
    );
    expect(result.summary.canPost).toBe(true);
    expect(result.summary.totalWithdrawals).toBe(9999999999.999);
    expect(result.summary.balanceDifference).toBeNull();
  });

  /** The scanner may leave an ambiguous date and printed zero unresolved in the same row. */
  it('preserves the specific OCR errors instead of adding missing-field errors', () => {
    const issues = ['AMBIGUOUS_DATE', 'ZERO_AMOUNT'];
    const result = validateStatement(
      draft,
      [{ ...row(1), date: null, amount: null, issues }],
      'USD',
      [],
    );
    expect(result.rows[0].validationErrors).toEqual(issues);
  });

  /** Low confidence and a disputed balance require attention without preventing import. */
  it('separates row warnings from statement currency and balance warnings', () => {
    const result = validateStatement(
      { currencyCode: null, openingBalance: 5, closingBalance: 22 },
      [
        { ...row(1), confidence: 0.799, issues: ['INVALID_BALANCE'] },
        { ...row(2), confidence: 0.8, amount: -0.126 },
      ],
      'USD',
      [],
    );
    expect(result.rows[0].warnings).toEqual(
      expect.arrayContaining(['LOW_CONFIDENCE', 'INVALID_BALANCE']),
    );
    expect(result.rows[1].warnings).toEqual([]);
    expect(result.summary.warnings).toEqual(
      expect.arrayContaining([
        'UNKNOWN_STATEMENT_CURRENCY',
        'BALANCE_MISMATCH',
      ]),
    );
    expect(result.summary.balanceDifference).toBe(-0.001);
    expect(result.summary.canPost).toBe(true);
  });

  /** An unresolved amount makes the complete statement balance unknowable. */
  it.each([null, 0, 0.0001])(
    'does not invent a discrepancy for excluded amount %s',
    /** Omit the balance comparison even when every selected amount is valid. */
    (amount) => {
      const result = validateStatement(
        { ...draft, closingBalance: 1 },
        [row(1), { ...row(2), amount, isExcluded: true }],
        'USD',
        [],
      );
      expect(result.summary.balanceDifference).toBeNull();
      expect(result.summary.warnings).not.toContain('BALANCE_MISMATCH');
      expect(result.summary.canPost).toBe(true);
    },
  );

  /** Prevent changing the account denomination or silently accepting an empty import. */
  it.each([
    ['EUR', [row(1)], 'CURRENCY_MISMATCH'],
    ['', [row(1)], 'MISSING_ACCOUNT_CURRENCY'],
    ['USD', [], 'NO_SELECTED_ROWS'],
  ] as const)(
    'requires a compatible account and selected rows %s',
    /** Report blocking conditions at statement scope. */
    (currency, rows, error) => {
      const result = validateStatement(draft, rows, currency, []);
      expect(result.summary.errors).toContain(error);
      expect(result.summary.canPost).toBe(false);
    },
  );
});
