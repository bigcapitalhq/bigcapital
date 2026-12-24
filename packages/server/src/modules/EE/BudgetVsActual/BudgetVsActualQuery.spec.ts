import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  getMonthsKeys,
  getPeriodKey,
  getPeriodLabel,
  mergeQueryWithDefaults,
  resolveBudgetVsActualDateRange,
} from './utils';
import { BudgetVsActualQuery } from './BudgetVsActualQuery';
import { BudgetVsActualQueryDto } from './BudgetVsActualQuery.dto';

describe('BudgetVsActualQuery', () => {
  it.each(['cash', 'accrual', undefined])(
    'accepts accounting basis %s',
    async (basis) => {
      const query = plainToInstance(BudgetVsActualQueryDto, {
        budgetId: 1,
        basis,
      });

      expect(await validate(query, { whitelist: true })).toEqual([]);
      expect(query.basis).toBe(basis);
    },
  );

  it('rejects an unknown accounting basis', async () => {
    const query = plainToInstance(BudgetVsActualQueryDto, {
      budgetId: 1,
      basis: 'unknown',
    });

    expect(await validate(query)).toContainEqual(
      expect.objectContaining({ property: 'basis' }),
    );
  });

  describe('report date range', () => {
    const budget = { fromDate: '2024-01-01', toDate: '2024-12-31' };

    it('uses the saved budget dates when report dates are omitted', () => {
      expect(resolveBudgetVsActualDateRange({}, budget)).toEqual(budget);
      expect(
        resolveBudgetVsActualDateRange({ toDate: '2024-03-31' }, budget),
      ).toEqual({ fromDate: budget.fromDate, toDate: '2024-03-31' });
    });

    it('accepts explicit budget boundaries and ranges within them', () => {
      expect(resolveBudgetVsActualDateRange(budget, budget)).toEqual(budget);
      const range = { fromDate: '2024-03-15', toDate: '2024-03-15' };
      expect(resolveBudgetVsActualDateRange(range, budget)).toEqual(range);
    });

    it.each([
      { fromDate: '2023-12-31' },
      { toDate: '2025-01-01' },
      { fromDate: '2024-05-01', toDate: '2024-03-31' },
      { toDate: '2024-02-30' },
    ])('rejects an invalid report range %j', (range) => {
      expect(() => resolveBudgetVsActualDateRange(range, budget)).toThrow();
    });
  });

  it('applies the default query values', () => {
    const query = mergeQueryWithDefaults({ budgetId: 1 } as any);

    expect(query.displayColumnsBy).toEqual('month');
    expect(query.numberFormat).toBeDefined();
    expect(query.numberFormat.precision).toEqual(2);
    expect(query.branchesIds).toEqual([]);
    expect(query.budgetAccounts).toEqual(false);
    expect(query.noneTransactions).toEqual(false);
    expect(query.showDifference).toEqual(false);
    expect(query.showDifferencePercentage).toEqual(false);
  });

  it('keeps the given query values over the defaults', () => {
    const query = mergeQueryWithDefaults({
      budgetId: 1,
      displayColumnsBy: 'year',
      fromDate: '2024-01-01',
      toDate: '2024-12-31',
      showDifference: true,
      showDifferencePercentage: true,
      budgetAccounts: true,
      noneTransactions: true,
    } as any);

    expect(query.displayColumnsBy).toEqual('year');
    expect(query.fromDate).toEqual('2024-01-01');
    expect(query.toDate).toEqual('2024-12-31');
    expect(query.showDifference).toEqual(true);
    expect(query.showDifferencePercentage).toEqual(true);
    expect(query.budgetAccounts).toEqual(true);
    expect(query.noneTransactions).toEqual(true);
  });

  it('exposes the difference columns state through the query predicates', () => {
    const hiddenQuery = new BudgetVsActualQuery({ budgetId: 1 } as any);
    expect(hiddenQuery.isDifferenceActive()).toEqual(false);
    expect(hiddenQuery.isDifferencePercentageActive()).toEqual(false);

    const visibleQuery = new BudgetVsActualQuery({
      budgetId: 1,
      showDifference: true,
      showDifferencePercentage: true,
    } as any);
    expect(visibleQuery.isDifferenceActive()).toEqual(true);
    expect(visibleQuery.isDifferencePercentageActive()).toEqual(true);
  });

  it('retrieves the period keys based on the display columns type', () => {
    expect(getPeriodKey('2024-02-01', 'month')).toEqual('2024-02');
    expect(getPeriodKey('2024-02-01', 'quarter')).toEqual('2024-Q1');
    expect(getPeriodKey('2024-02-01', 'year')).toEqual('2024');
  });

  it('retrieves the period labels based on the display columns type', () => {
    expect(getPeriodLabel('2024-02-01', 'month')).toEqual('Feb 2024');
    expect(getPeriodLabel('2024-02-01', 'quarter')).toEqual('Q1 2024');
    expect(getPeriodLabel('2024-02-01', 'year')).toEqual('2024');
  });

  it('retrieves the months keys of the given date range', () => {
    expect(getMonthsKeys('2024-01-01', '2024-03-31')).toEqual([
      '2024-01',
      '2024-02',
      '2024-03',
    ]);
    expect(getMonthsKeys('2024-01-01', '2024-12-31')).toHaveLength(12);
  });
});
