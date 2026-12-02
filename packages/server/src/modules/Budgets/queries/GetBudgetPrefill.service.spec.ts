import { AccountingBasis } from '@/common/types/AccountingBasis';
import { ServiceError } from '@/modules/Items/ServiceError';
import { GetBudgetPrefill } from './GetBudgetPrefill.service';
import { BudgetType, ERRORS } from '../types/Budgets.types';

function createTransactionQueryMock(rows: unknown[]) {
  const query = {
    modify: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    sum: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    groupByRaw: jest.fn().mockReturnThis(),
    castTo: jest.fn().mockResolvedValue(rows),
  };
  return query;
}

function createAccountQueryMock(accounts: unknown[]) {
  return {
    whereIn: jest.fn().mockResolvedValue(accounts),
  };
}

function createService(transactionRows: unknown[], accounts: unknown[]) {
  const transactionQuery = createTransactionQueryMock(transactionRows);
  const accountQuery = createAccountQueryMock(accounts);
  const transactionModel = jest.fn(() => ({ query: () => transactionQuery }));
  const accountModel = jest.fn(() => ({ query: () => accountQuery }));

  const service = new GetBudgetPrefill(
    transactionModel as never,
    accountModel as never,
  );
  return { service, transactionQuery, accountQuery };
}

describe('GetBudgetPrefill', () => {
  it.each([AccountingBasis.Cash, AccountingBasis.Accrual, undefined])(
    'uses the ledger filter for report basis %s',
    async (basis) => {
      const { service, transactionQuery } = createService([], []);

      await service.getBudgetPrefill({
        fromDate: '2024-01-01',
        toDate: '2024-12-31',
        basis,
      });

      expect(transactionQuery.modify).toHaveBeenCalledWith(
        'filterByBasis',
        basis,
      );
    },
  );

  it('maps actuals to the matching target months and account normal', async () => {
    const { service } = createService(
      [
        { accountId: 1, month: '2023-01', credit: 100, debit: 0 },
        { accountId: 1, month: '2023-02', credit: 50, debit: 10 },
        { accountId: 2, month: '2023-01', credit: 0, debit: 200 },
      ],
      [
        { id: 1, accountNormal: 'credit' },
        { id: 2, accountNormal: 'debit' },
      ],
    );

    const result = await service.getBudgetPrefill({
      fromDate: '2024-01-01',
      toDate: '2024-02-29',
      sourceYear: 2023,
    });

    expect(result.sourceYear).toBe(2023);
    expect(result.fromDate).toBe('2024-01-01');
    expect(result.toDate).toBe('2024-02-29');
    expect(result.entries).toEqual([
      { accountId: 1, date: '2024-01-01', amount: 100 },
      { accountId: 2, date: '2024-01-01', amount: 200 },
      { accountId: 1, date: '2024-02-01', amount: 40 },
    ]);
  });

  it('shifts both ends of a budget period that spans calendar years', async () => {
    const { service, transactionQuery } = createService(
      [{ accountId: 1, month: '2022-02', credit: 25, debit: 0 }],
      [{ id: 1, accountNormal: 'credit' }],
    );

    const result = await service.getBudgetPrefill({
      fromDate: '2023-07-15',
      toDate: '2024-02-10',
      sourceYear: 2021,
    });

    expect(transactionQuery.where).toHaveBeenCalledWith(
      'date',
      '>=',
      '2021-07-01',
    );
    expect(transactionQuery.where).toHaveBeenCalledWith(
      'date',
      '<=',
      '2022-02-28',
    );
    expect(result).toEqual({
      sourceYear: 2021,
      fromDate: '2023-07-01',
      toDate: '2024-02-29',
      entries: [{ accountId: 1, date: '2024-02-01', amount: 25 }],
    });
  });

  it('prefills net negative actuals and skips months with a zero balance', async () => {
    const { service } = createService(
      [
        { accountId: 1, month: '2023-01', credit: 150, debit: 100 },
        { accountId: 1, month: '2023-02', credit: 100, debit: 100 },
      ],
      [{ id: 1, accountNormal: 'debit' }],
    );

    const result = await service.getBudgetPrefill({
      fromDate: '2024-01-01',
      toDate: '2024-02-29',
      sourceYear: 2023,
    });

    expect(result.entries).toEqual([
      { accountId: 1, date: '2024-01-01', amount: -50 },
    ]);
  });

  it.each([
    [BudgetType.BalanceSheet, 2],
    [BudgetType.ProfitAndLoss, 1],
  ])(
    'returns only %s accounts when a budget type is selected',
    async (budgetType, accountId) => {
      const { service } = createService(
        [
          { accountId: 1, month: '2023-01', credit: 100, debit: 0 },
          { accountId: 2, month: '2023-01', credit: 100, debit: 0 },
        ],
        [
          { id: 1, accountNormal: 'credit', accountRootType: 'income' },
          { id: 2, accountNormal: 'credit', accountRootType: 'liability' },
        ],
      );

      const result = await service.getBudgetPrefill({
        fromDate: '2024-01-01',
        toDate: '2024-01-31',
        budgetType,
      });

      expect(result.entries).toEqual([
        { accountId, date: '2024-01-01', amount: 100 },
      ]);
    },
  );

  it('returns an empty entries list when there are no transactions', async () => {
    const { service } = createService([], []);

    const result = await service.getBudgetPrefill({
      fromDate: '2024-01-01',
      toDate: '2024-12-31',
      sourceYear: 2023,
    });

    expect(result.entries).toEqual([]);
  });

  it('uses actuals from the budget year without shifting the months', async () => {
    const { service, transactionQuery } = createService(
      [{ accountId: 1, month: '2024-02', credit: 40, debit: 0 }],
      [{ id: 1, accountNormal: 'credit' }],
    );

    const result = await service.getBudgetPrefill({
      fromDate: '2024-02-01',
      toDate: '2024-02-29',
      sourceYear: 2024,
    });

    expect(transactionQuery.where).toHaveBeenCalledWith(
      'date',
      '>=',
      '2024-02-01',
    );
    expect(transactionQuery.where).toHaveBeenCalledWith(
      'date',
      '<=',
      '2024-02-29',
    );
    expect(result).toEqual({
      sourceYear: 2024,
      fromDate: '2024-02-01',
      toDate: '2024-02-29',
      entries: [{ accountId: 1, date: '2024-02-01', amount: 40 }],
    });
  });

  it('rejects a source year after the budget year', async () => {
    const { service } = createService([], []);

    await expect(
      service.getBudgetPrefill({
        fromDate: '2024-01-01',
        toDate: '2024-12-31',
        sourceYear: 2025,
      }),
    ).rejects.toBeInstanceOf(ServiceError);

    try {
      await service.getBudgetPrefill({
        fromDate: '2024-01-01',
        toDate: '2024-12-31',
        sourceYear: 2025,
      });
    } catch (error) {
      expect((error as ServiceError).errorType).toBe(
        ERRORS.BUDGET_PREFILL_INVALID_SOURCE_YEAR,
      );
    }
  });
});
