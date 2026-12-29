import { ACCOUNT_ROOT_TYPE, ACCOUNT_TYPE } from '@/constants/accounts';
import { GetBudgetAccounts } from './GetBudgetAccounts.service';

function createAccount(
  id: number,
  accountType: string,
  accountRootType: string,
) {
  return {
    id,
    name: `Account ${id}`,
    code: String(id),
    accountType,
    accountTypeLabel: accountType,
    accountRootType,
    parentAccountId: null as number | null,
    active: true as boolean | 0 | 1,
  };
}

function createService(
  accounts: ReturnType<typeof createAccount>[],
  savedAccountIds: number[] = [],
) {
  const budgetQuery = {
    findById: jest.fn().mockReturnThis(),
    withGraphFetched: jest.fn().mockReturnThis(),
    modifyGraph: jest.fn().mockReturnThis(),
    throwIfNotFound: jest.fn().mockResolvedValue({
      entries: savedAccountIds.map((accountId) => ({ accountId })),
    }),
  };

  return new GetBudgetAccounts(
    { t: (key: string) => key } as never,
    (() => ({ query: () => ({ select: async () => accounts }) })) as never,
    (() => ({ query: () => budgetQuery })) as never,
  );
}

describe('GetBudgetAccounts', () => {
  it('uses financial statement sections and nests editable subaccounts', async () => {
    const service = createService([
      {
        ...createAccount(2, ACCOUNT_TYPE.INCOME, ACCOUNT_ROOT_TYPE.INCOME),
        parentAccountId: 1,
      },
      createAccount(1, ACCOUNT_TYPE.INCOME, ACCOUNT_ROOT_TYPE.INCOME),
      createAccount(
        3,
        ACCOUNT_TYPE.COST_OF_GOODS_SOLD,
        ACCOUNT_ROOT_TYPE.EXPENSE,
      ),
      createAccount(4, ACCOUNT_TYPE.CASH, ACCOUNT_ROOT_TYPE.ASSET),
      createAccount(5, ACCOUNT_TYPE.EQUITY, ACCOUNT_ROOT_TYPE.EQUITY),
    ]);

    const result = await service.getBudgetAccounts();

    expect(result.profitAndLoss.map(({ name }) => name)).toEqual([
      'profit_loss_sheet.income',
      'profit_loss_sheet.cost_of_sales',
    ]);
    expect(result.profitAndLoss[0].children).toMatchObject([
      { account: { id: 1 }, children: [{ account: { id: 2 } }] },
    ]);
    expect(result.balanceSheet).toMatchObject([
      {
        name: 'balance_sheet.assets',
        children: [
          {
            name: 'balance_sheet.current_asset',
            children: [
              {
                name: 'balance_sheet.cash_and_cash_equivalents',
                children: [{ account: { id: 4 } }],
              },
            ],
          },
        ],
      },
      {
        name: 'balance_sheet.liabilities_and_equity',
        children: [
          { name: 'balance_sheet.equity', children: [{ account: { id: 5 } }] },
        ],
      },
    ]);
  });

  it('retains saved inactive accounts and keeps eligible orphans editable', async () => {
    const service = createService(
      [
        {
          ...createAccount(1, ACCOUNT_TYPE.EXPENSE, ACCOUNT_ROOT_TYPE.EXPENSE),
          active: 0,
        },
        {
          ...createAccount(2, ACCOUNT_TYPE.EXPENSE, ACCOUNT_ROOT_TYPE.EXPENSE),
          parentAccountId: 1,
        },
        {
          ...createAccount(3, ACCOUNT_TYPE.EXPENSE, ACCOUNT_ROOT_TYPE.EXPENSE),
          active: false,
        },
      ],
      [3],
    );

    const result = await service.getBudgetAccounts(42);

    expect(
      result.profitAndLoss[0].children.map((row) => row.account?.id),
    ).toEqual([2, 3]);
    expect(
      (await service.getBudgetAccounts()).profitAndLoss[0].children.map(
        (row) => row.account?.id,
      ),
    ).toEqual([2]);

    const savedOnly = await service.getBudgetAccounts(42, {
      includeActiveAccounts: false,
    });
    expect(
      savedOnly.profitAndLoss[0].children.map((row) => row.account?.id),
    ).toEqual([3]);
  });

  it('returns unclassified accounts for legacy mixed budgets', async () => {
    const service = createService([createAccount(1, 'legacy-type', '')]);

    await expect(service.getBudgetAccounts()).resolves.toMatchObject({
      profitAndLoss: [],
      balanceSheet: [],
      unclassifiedAccounts: [{ account: { id: 1 } }],
    });
  });
});
