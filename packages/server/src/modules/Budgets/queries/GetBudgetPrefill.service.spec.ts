import { AccountingBasis } from '@/common/types/AccountingBasis';
import { ServiceError } from '@/modules/Items/ServiceError';
import { BudgetPrefillRepository } from '../repositories/BudgetPrefill.repository';
import { GetBudgetPrefill } from './GetBudgetPrefill.service';
import { BudgetType, ERRORS } from '../types/Budgets.types';

function createService(rows: readonly unknown[] = []) {
  const transactionQuery = {
    modify: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    whereIn: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    withGraphFetched: jest.fn().mockReturnThis(),
    modifyGraph: jest.fn().mockReturnThis(),
    castTo: jest.fn().mockResolvedValue(rows),
  };
  const accountQuery = {
    select: jest.fn().mockReturnThis(),
    whereIn: jest.fn().mockReturnThis(),
  };
  const repository = new BudgetPrefillRepository(
    jest.fn().mockReturnValue({ query: () => transactionQuery }),
    jest.fn().mockReturnValue({ query: () => accountQuery }),
  );

  return { service: new GetBudgetPrefill(repository), transactionQuery };
}

describe('GetBudgetPrefill', () => {
  it.each([AccountingBasis.Cash, AccountingBasis.Accrual, undefined])(
    'uses the ledger filter for report basis %s',
    async (basis) => {
      const { service, transactionQuery } = createService();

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
    const creditAccount = { accountNormal: 'credit' };
    const debitAccount = { accountNormal: 'debit' };
    const { service } = createService([
      {
        accountId: 1,
        month: '2023-01',
        credit: 100,
        debit: 0,
        account: creditAccount,
      },
      {
        accountId: 1,
        month: '2023-02',
        credit: 50,
        debit: 10,
        account: creditAccount,
      },
      {
        accountId: 2,
        month: '2023-01',
        credit: 0,
        debit: 200,
        account: debitAccount,
      },
    ]);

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
    const { service, transactionQuery } = createService([
      {
        accountId: 1,
        month: '2022-02',
        credit: 25,
        debit: 0,
        account: { accountNormal: 'credit' },
      },
    ]);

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
    const account = { accountNormal: 'debit' };
    const { service } = createService([
      { accountId: 1, month: '2023-01', credit: 150, debit: 100, account },
      { accountId: 1, month: '2023-02', credit: 100, debit: 100, account },
    ]);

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
      const { service } = createService([
        {
          accountId: 1,
          month: '2023-01',
          credit: 100,
          debit: 0,
          account: { accountNormal: 'credit', accountRootType: 'income' },
        },
        {
          accountId: 2,
          month: '2023-01',
          credit: 100,
          debit: 0,
          account: { accountNormal: 'credit', accountRootType: 'liability' },
        },
      ]);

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
    const { service } = createService();

    const result = await service.getBudgetPrefill({
      fromDate: '2024-01-01',
      toDate: '2024-12-31',
      sourceYear: 2023,
    });

    expect(result.entries).toEqual([]);
  });

  it('uses actuals from the budget year without shifting the months', async () => {
    const { service, transactionQuery } = createService([
      {
        accountId: 1,
        month: '2024-02',
        credit: 40,
        debit: 0,
        account: { accountNormal: 'credit' },
      },
    ]);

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
    const { service } = createService();
    const result = service.getBudgetPrefill({
      fromDate: '2024-01-01',
      toDate: '2024-12-31',
      sourceYear: 2025,
    });

    await expect(result).rejects.toBeInstanceOf(ServiceError);
    await expect(result).rejects.toMatchObject({
      errorType: ERRORS.BUDGET_PREFILL_INVALID_SOURCE_YEAR,
    });
  });
});
