import { GeneralLedgerRepository } from './GeneralLedgerRepository';
import { getFiscalYearStartDate } from './utils';

describe('getFiscalYearStartDate', () => {
  it.each([
    ['2026-03-01', 'january', '2026-01-01'],
    ['2026-01-01', 'january', '2026-01-01'],
    ['2026-12-31', 'january', '2026-01-01'],
    ['2026-08-15', 'july', '2026-07-01'],
    ['2026-03-01', 'july', '2025-07-01'],
    ['2026-06-30', 'july', '2025-07-01'],
    ['2026-03-01', 'April', '2025-04-01'],
    ['2026-03-01', null, '2026-01-01'],
    ['2026-03-01', 'unknown', '2026-01-01'],
  ])(
    '%s with a fiscal year starting in %s -> %s',
    (date, fiscalYear, expected) => {
      expect(getFiscalYearStartDate(date, fiscalYear)).toBe(expected);
    },
  );
});

describe('GeneralLedgerRepository opening balance', () => {
  const makeAccount = (id: number, profitLoss: boolean) => ({
    id,
    isProfitLossSheet: () => profitLoss,
  });

  const run = (accounts, fiscalYear: string | null, fromDate: string) => {
    const repository = new GeneralLedgerRepository();
    (repository as any).accounts = accounts;
    (repository as any).tenant = { metadata: { fiscalYear } };
    (repository as any).filter = { fromDate };

    const calls: Array<[string, ...unknown[]]> = [];
    const builder = {
      whereNotIn: (...args) => (calls.push(['whereNotIn', ...args]), builder),
      orWhere: (...args) => (calls.push(['orWhere', ...args]), builder),
    };
    const query = {
      where: (callback) => {
        calls.push(['where']);
        callback(builder);
        return query;
      },
    };
    (repository as any).excludeProfitLossBeforeFiscalYear(query);
    return calls;
  };

  it('limits income and expense accounts to the current fiscal year', () => {
    const calls = run(
      [makeAccount(1, false), makeAccount(2, true), makeAccount(3, true)],
      'july',
      '2026-03-01',
    );
    expect(calls).toEqual([
      ['where'],
      ['whereNotIn', 'accountId', [2, 3]],
      ['orWhere', 'date', '>=', '2025-07-01'],
    ]);
  });

  it('leaves the query alone when there are no income or expense accounts', () => {
    expect(run([makeAccount(1, false)], 'january', '2026-03-01')).toEqual([]);
  });
});
