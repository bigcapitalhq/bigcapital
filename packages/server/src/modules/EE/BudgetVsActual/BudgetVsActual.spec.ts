import { BudgetVsActual } from './BudgetVsActual';
import { BudgetVsActualRepository } from './BudgetVsActualRepository';
import {
  IBudgetVsActualQuery,
  IBudgetVsActualSourceStatement,
} from './BudgetVsActual.types';
import { BudgetType } from '@/modules/EE/Budgets/types/Budgets.types';
import { ACCOUNT_TYPE } from '@/constants/accounts';

describe('BudgetVsActual', () => {
  const query = {
    budgetId: 1,
    fromDate: '2024-01-01',
    toDate: '2024-01-31',
    displayColumnsBy: 'month',
  } as IBudgetVsActualQuery;

  const buildReport = (
    repository,
    queryOverrides: Partial<IBudgetVsActualQuery> = {},
    source?: IBudgetVsActualSourceStatement,
  ) => {
    const report = new BudgetVsActual(
      {
        actualOpeningTransactions: [],
        ...repository,
      } as BudgetVsActualRepository,
      { ...query, ...queryOverrides },
      { t: (key: string) => key } as never,
      { baseCurrency: 'USD', dateFormat: 'YYYY MMM DD' },
    );
    return report.reportData(source);
  };

  it('computes the difference as actual minus the budget', () => {
    const repository = {
      accounts: [
        {
          id: 1,
          code: '4000',
          name: 'Sales',
          accountType: 'income',
          accountNormal: 'credit',
        },
      ],
      budgetEntries: [{ accountId: 1, date: '2024-01-01', amount: 150000 }],
      actualTransactions: [
        {
          accountId: 1,
          date: '2024-01',
          credit: '159000',
          debit: '0',
          account: { accountNormal: 'credit' },
        },
      ],
    };
    const report = buildReport(repository);

    expect(report.periods).toHaveLength(1);
    expect(report.periods[0].key).toEqual('2024-01');
    expect(report.accounts[0].total.budget).toEqual(150000);
    expect(report.accounts[0].total.actual).toEqual(159000);
    expect(report.accounts[0].total.difference).toEqual(9000);
    expect(report.accounts[0].total.formattedDifference).toEqual('$9,000.00');
    expect(report.accounts[0].total.differencePercentage).toEqual(0.06);
    expect(report.accounts[0].total.formattedDifferencePercentage).toEqual(
      '%6.00',
    );
  });

  it('computes a negative difference when the actual is below the budget', () => {
    const repository = {
      accounts: [
        {
          id: 1,
          code: '5000',
          name: 'Expenses',
          accountType: 'expense',
          accountNormal: 'debit',
        },
      ],
      budgetEntries: [{ accountId: 1, date: '2024-01-01', amount: 150000 }],
      actualTransactions: [
        {
          accountId: 1,
          date: '2024-01',
          credit: '0',
          debit: '141000',
          account: { accountNormal: 'debit' },
        },
      ],
    };
    const report = buildReport(repository);

    expect(report.accounts[0].total.actual).toEqual(141000);
    expect(report.accounts[0].total.difference).toEqual(-9000);
    expect(report.accounts[0].total.formattedDifference).toEqual('-$9,000.00');
    expect(report.accounts[0].total.differencePercentage).toEqual(-0.06);
    expect(report.accounts[0].total.formattedDifferencePercentage).toEqual(
      '-%6.00',
    );
  });

  it('returns a null percentage and empty text for an unbudgeted amount', () => {
    const expense = account(1, ACCOUNT_TYPE.EXPENSE);
    const report = buildReport({
      accounts: [expense],
      budgetEntries: [],
      actualTransactions: [amounts(expense.id, 0, 15).transaction],
    });
    const unbudgeted = {
      budget: 0,
      actual: 15,
      difference: 15,
      differencePercentage: null,
      formattedDifferencePercentage: '',
    };
    expect(report.accounts[0]).toMatchObject({
      cells: [unbudgeted],
      total: unbudgeted,
    });
    expect(report.totals).toMatchObject({
      periods: [unbudgeted],
      total: unbudgeted,
    });
  });

  it('sums the report totals of all accounts', () => {
    const repository = {
      accounts: [
        {
          id: 1,
          code: '4000',
          name: 'Sales',
          accountType: 'income',
          accountNormal: 'credit',
        },
        {
          id: 2,
          code: '5000',
          name: 'Expenses',
          accountType: 'expense',
          accountNormal: 'debit',
        },
      ],
      budgetEntries: [
        { accountId: 1, date: '2024-01-01', amount: 150000 },
        { accountId: 2, date: '2024-01-01', amount: 50000 },
      ],
      actualTransactions: [
        {
          accountId: 1,
          date: '2024-01',
          credit: '159000',
          debit: '0',
          account: { accountNormal: 'credit' },
        },
        {
          accountId: 2,
          date: '2024-01',
          credit: '0',
          debit: '60000',
          account: { accountNormal: 'debit' },
        },
      ],
    };
    const report = buildReport(repository);

    expect(report.totals.total.budget).toEqual(200000);
    expect(report.totals.total.actual).toEqual(219000);
    expect(report.totals.total.difference).toEqual(19000);
    expect(report.totals.total.differencePercentage).toEqual(0.095);
    expect(report.totals.periods[0].difference).toEqual(19000);
    expect(report.rows).toBeUndefined();
  });

  const account = (
    id: number,
    accountType: string,
    parentAccountId: number | null = null,
  ) => ({
    id,
    name: `Account ${id}`,
    code: `${id}00`,
    accountType,
    parentAccountId,
  });

  const amounts = (accountId: number, budget: number, actual: number) => ({
    entry: { accountId, amount: budget, date: '2024-01-01' },
    transaction: { accountId, debit: actual, credit: 0, date: '2024-01' },
  });

  it('shows zero differences for matching amounts and leaves empty periods blank', () => {
    const expense = account(1, ACCOUNT_TYPE.EXPENSE);
    const { entry, transaction } = amounts(expense.id, 100, 100);
    const report = buildReport(
      {
        budget: { budgetType: BudgetType.ProfitAndLoss },
        accounts: [expense],
        statementAccounts: [expense],
        budgetEntries: [entry],
        actualTransactions: [transaction],
      },
      { toDate: '2024-02-29' },
    );

    expect(report.accounts[0].cells).toMatchObject([
      {
        formattedDifference: '0.00',
        differencePercentage: 0,
        formattedDifferencePercentage: '%0.00',
      },
      {
        formattedDifference: '',
        differencePercentage: null,
        formattedDifferencePercentage: '',
      },
    ]);
  });

  it.each(['month', 'quarter'] as const)(
    'returns a null total percentage for offsetting budget entries grouped by %s',
    (displayColumnsBy) => {
      const expense = account(1, ACCOUNT_TYPE.EXPENSE);
      const report = buildReport(
        {
          budget: { budgetType: BudgetType.ProfitAndLoss },
          accounts: [expense],
          statementAccounts: [expense],
          budgetEntries: [
            { accountId: 1, date: '2024-01-01', amount: 10 },
            { accountId: 1, date: '2024-02-01', amount: 20 },
            { accountId: 1, date: '2024-03-01', amount: -30 },
          ],
          actualTransactions: [amounts(expense.id, 0, 1).transaction],
        },
        { toDate: '2024-03-31', displayColumnsBy },
      );
      const netZero = {
        budget: 0,
        difference: 1,
        differencePercentage: null,
        formattedDifferencePercentage: '',
      };
      expect(report.accounts[0].total).toMatchObject(netZero);
      expect(report.totals.total).toMatchObject(netZero);
      if (displayColumnsBy === 'quarter') {
        expect(report.totals.periods).toMatchObject([netZero]);
      }
    },
  );

  it('calculates a percentage for a budget of one thousandth', () => {
    const expense = account(1, ACCOUNT_TYPE.EXPENSE);
    const { entry, transaction } = amounts(expense.id, 0.001, 0.002);
    const report = buildReport({
      accounts: [expense],
      budgetEntries: [entry],
      actualTransactions: [transaction],
    });
    expect(report.accounts[0].total).toMatchObject({
      budget: 0.001,
      differencePercentage: 1,
      formattedDifferencePercentage: '%100.00',
    });
  });

  it('leaves the percentage empty when the net income budget is exactly zero', () => {
    const accounts = [
      account(1, ACCOUNT_TYPE.INCOME),
      account(2, ACCOUNT_TYPE.OTHER_INCOME),
      account(3, ACCOUNT_TYPE.OTHER_EXPENSE),
    ];
    const entries = [amounts(1, 10, 1), amounts(2, 20, 0), amounts(3, 30, 0)];
    const report = buildReport({
      budget: { budgetType: BudgetType.ProfitAndLoss },
      accounts,
      statementAccounts: accounts,
      budgetEntries: entries.map(({ entry }) => entry),
      actualTransactions: entries.map(({ transaction }) => transaction),
    });
    const netIncome = report.rows.find(({ id }) => id === 'NET_INCOME');
    const variance = {
      budget: 0,
      difference: 1,
      differencePercentage: null,
      formattedDifferencePercentage: '',
    };
    expect(netIncome).toMatchObject({ cells: [variance], total: variance });
  });

  it('shows Profit & Loss activity within each period and totals the report range', () => {
    const sales = account(1, ACCOUNT_TYPE.INCOME);
    const actuals = {
      total: { amount: 200 },
      horizontalTotals: [100, 100, 0].map((amount) => ({ total: { amount } })),
    };
    const report = buildReport(
      {
        budget: { budgetType: BudgetType.ProfitAndLoss },
        accounts: [sales],
        statementAccounts: [sales],
        budgetEntries: [
          amounts(sales.id, 120, 0).entry,
          { accountId: sales.id, amount: 150, date: '2024-02-01' },
        ],
        actualTransactions: [],
      },
      { toDate: '2024-03-31' },
      {
        rows: [
          {
            id: 'INCOME',
            name: 'Income',
            nodeType: 'ACCOUNTS',
            ...actuals,
            children: [
              {
                id: sales.id,
                name: sales.name,
                nodeType: 'ACCOUNT',
                ...actuals,
              },
            ],
          },
          {
            id: 'NET_INCOME',
            name: 'Net income',
            nodeType: 'EQUATION',
            ...actuals,
          },
        ],
      },
    );

    const cells = [
      { budget: 120, actual: 100, difference: -20 },
      { budget: 150, actual: 100, difference: -50 },
      { budget: 0, actual: 0, difference: 0 },
    ];
    const total = { budget: 270, actual: 200, difference: -70 };
    expect(report.accounts[0]).toMatchObject({ cells, total });
    expect(report.rows).toMatchObject([
      { cells, total, children: [{ cells, total }] },
      { cells, total },
    ]);
    expect(report.totals).toMatchObject({ periods: cells, total });
  });

  it.each([
    [{}, [1, 2, 3, 4, 5, 6]],
    [{ noneTransactions: true }, [1, 2, 5]],
    [{ budgetAccounts: true }, [3, 4, 5]],
    [{ budgetAccounts: true, noneTransactions: true }, [1, 2, 3, 4, 5]],
  ] as const)('applies %j to legacy mixed budgets', (filter, visibleIds) => {
    const accounts = [1, 2, 3, 4, 5, 6].map((id) =>
      account(id, ACCOUNT_TYPE.CASH),
    );
    const report = buildReport(
      {
        accounts,
        budgetAccountIds: new Set([3, 4, 5]),
        budgetEntries: [
          amounts(3, 100, 0).entry,
          amounts(4, 25, 0).entry,
          { ...amounts(4, -25, 0).entry, date: '2024-02-01' },
          amounts(5, 10, 10).entry,
        ],
        actualTransactions: [
          amounts(1, 0, 50).transaction,
          { ...amounts(2, 0, 20).transaction, credit: 20 },
          amounts(5, 10, 10).transaction,
        ],
        actualOpeningTransactions: [amounts(6, 0, 15).transaction],
      },
      { ...filter, toDate: '2024-02-29' },
    );

    expect(report.accounts.map(({ accountId }) => accountId)).toEqual(
      visibleIds,
    );
    expect(report.totals.total).toMatchObject({ budget: 110, actual: 75 });
    expect(report.totals.periods).toMatchObject([
      { budget: 135, actual: 75 },
      { budget: -25, actual: 75 },
    ]);
  });

  it.each([
    [{ budgetAccounts: true }, 2],
    [{ noneTransactions: true }, 3],
  ] as const)(
    'preserves statement totals and formulas with %j even when their accounts are hidden',
    (filter, hiddenId) => {
      const accounts = [
        account(1, ACCOUNT_TYPE.INCOME),
        account(2, ACCOUNT_TYPE.COST_OF_GOODS_SOLD),
        account(3, ACCOUNT_TYPE.EXPENSE),
      ];
      const repository = {
        budget: { budgetType: BudgetType.ProfitAndLoss },
        accounts,
        statementAccounts: accounts,
        budgetEntries: [amounts(1, 300, 0).entry, amounts(3, 75, 0).entry],
        budgetAccountIds: new Set([1, 3]),
        actualTransactions: [
          amounts(1, 0, 400).transaction,
          amounts(2, 0, 120).transaction,
        ],
      };
      const all = buildReport(repository);
      const filtered = buildReport(repository, filter);
      const summary = ({ id, cells, total }) => ({ id, cells, total });

      expect(filtered.accounts.map(({ accountId }) => accountId)).not.toContain(
        hiddenId,
      );
      expect(
        filtered.rows
          .flatMap(({ children }) => children ?? [])
          .map(({ accountId }) => accountId),
      ).not.toContain(hiddenId);
      expect(filtered.rows.map(summary)).toEqual(all.rows.map(summary));
      expect(filtered.totals).toEqual(all.totals);
      expect(
        filtered.rows.find(({ id }) => id === 'GROSS_PROFIT')?.total,
      ).toMatchObject({
        budget: 300,
        actual: 280,
      });
      expect(
        filtered.rows.find(({ id }) => id === 'NET_INCOME')?.total,
      ).toMatchObject({
        budget: 225,
        actual: 280,
      });
    },
  );

  it.each([
    [{}, [1, 2, 3]],
    [{ budgetAccounts: true }, [2]],
    [{ budgetAccounts: true, noneTransactions: true }, [2]],
  ] as const)(
    'keeps a budgeted child and its parent with %j when the ledger is empty',
    (filter, visibleIds) => {
      const accounts = [
        account(1, ACCOUNT_TYPE.INCOME),
        account(2, ACCOUNT_TYPE.INCOME, 1),
        account(3, ACCOUNT_TYPE.EXPENSE),
      ];
      const repository = {
        budget: { budgetType: BudgetType.ProfitAndLoss },
        accounts: [accounts[1]],
        statementAccounts: accounts,
        budgetEntries: [amounts(2, 100, 0).entry],
        budgetAccountIds: new Set([2]),
        actualTransactions: [],
      };
      const report = buildReport(repository, filter, { rows: [] });

      expect(report.rows[0]).toMatchObject({
        total: { budget: 100, actual: 0 },
        children: [
          {
            accountId: 1,
            children: [{ accountId: 2, total: { budget: 100, actual: 0 } }],
          },
        ],
      });
      expect(report.totals.total.budget).toBe(100);
      expect(report.accounts.map(({ accountId }) => accountId)).toEqual(
        visibleIds,
      );
    },
  );

  it('rolls up Profit & Loss accounts and evaluates each statement formula', () => {
    const parent = account(1, ACCOUNT_TYPE.INCOME);
    const child = account(2, ACCOUNT_TYPE.INCOME, parent.id);
    const accounts = [
      parent,
      child,
      account(3, ACCOUNT_TYPE.COST_OF_GOODS_SOLD),
      account(4, ACCOUNT_TYPE.EXPENSE),
      account(5, ACCOUNT_TYPE.OTHER_INCOME),
    ];
    const data = [
      amounts(1, 100, 110),
      amounts(2, 200, 260),
      amounts(3, 80, 90),
      amounts(4, 60, 100),
      amounts(5, 20, 50),
    ];
    const report = buildReport(
      {
        budget: { budgetType: BudgetType.ProfitAndLoss },
        accounts,
        statementAccounts: accounts,
        budgetEntries: [
          ...data.map(({ entry }) => entry),
          { accountId: child.id, date: '2024-02-01', amount: 50 },
        ],
        actualTransactions: data.map(({ transaction }) => transaction),
      },
      { toDate: '2024-02-29' },
    );

    expect(report.rows?.map(({ id }) => id)).toEqual([
      'INCOME',
      'COST_OF_SALES',
      'GROSS_PROFIT',
      'EXPENSES',
      'NET_OPERATING_INCOME',
      'OTHER_INCOME',
      'NET_INCOME',
    ]);
    const [income, , grossProfit, , operatingIncome, , netIncome] = report.rows;
    expect(income).toMatchObject({
      cells: [
        { budget: 300, actual: 370 },
        { budget: 50, actual: 0 },
      ],
      children: [
        {
          accountId: parent.id,
          total: { budget: 350, actual: 370 },
          children: [
            { accountId: child.id, total: { budget: 250, actual: 260 } },
          ],
        },
      ],
    });
    expect(grossProfit.total).toMatchObject({ budget: 270, actual: 280 });
    expect(operatingIncome.total).toMatchObject({ budget: 210, actual: 180 });
    expect(netIncome).toMatchObject({
      cells: [
        { budget: 180, actual: 230, difference: 50 },
        { budget: 50, actual: 0, difference: -50 },
      ],
      total: { budget: 230, actual: 230, differencePercentage: 0 },
    });
    expect(report.accounts[0].total.budget).toBe(100);
  });

  it('groups Balance Sheet amounts and retains ancestors of a selected child', () => {
    const parent = account(1, ACCOUNT_TYPE.CASH);
    const child = account(2, ACCOUNT_TYPE.CASH, parent.id);
    const sibling = account(3, ACCOUNT_TYPE.CASH, parent.id);
    const liability = account(4, ACCOUNT_TYPE.OTHER_CURRENT_LIABILITY);
    const equity = account(5, ACCOUNT_TYPE.EQUITY);
    const data = [amounts(2, 100, 120), amounts(4, 0, 45), amounts(5, 30, 25)];
    const report = buildReport({
      budget: { budgetType: BudgetType.BalanceSheet, fromDate: query.fromDate },
      accounts: [child, liability, equity],
      statementAccounts: [parent, child, sibling, liability, equity],
      budgetEntries: data.map(({ entry }) => entry),
      actualTransactions: data.map(({ transaction }) => transaction),
    });

    expect(report.rows).toMatchObject([
      {
        id: 'ASSETS',
        total: { budget: 100, actual: 120 },
        children: [
          {
            id: 'CURRENT_ASSETS',
            children: [
              {
                id: 'CASH_EQUIVALENTS',
                children: [
                  { accountId: parent.id, children: [{ accountId: child.id }] },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'LIABILITY_EQUITY',
        total: { budget: 30, actual: 70 },
        children: [
          {
            id: 'LIABILITY',
            children: [
              {
                id: 'CURRENT_LIABILITY',
                total: {
                  budget: 0,
                  actual: 45,
                  differencePercentage: null,
                  formattedDifferencePercentage: '',
                },
              },
            ],
          },
          { id: 'EQUITY', children: [{ accountId: equity.id }] },
        ],
      },
    ]);
  });

  it('compares closing balances when the Balance Sheet starts partway through the budget', () => {
    const cash = account(1, ACCOUNT_TYPE.CASH);
    const report = buildReport(
      {
        budget: { budgetType: BudgetType.BalanceSheet, fromDate: '2024-01-01' },
        accounts: [cash],
        statementAccounts: [cash],
        budgetEntries: [
          amounts(cash.id, 100, 0).entry,
          { accountId: cash.id, date: '2024-03-01', amount: 50 },
        ],
        actualTransactions: [],
      },
      { fromDate: '2024-02-01', toDate: '2024-04-30' },
      {
        rows: [
          {
            id: cash.id,
            name: cash.name,
            nodeType: 'ACCOUNT',
            total: { amount: 130 },
            horizontalTotals: [120, 130, 130].map((amount) => ({
              total: { amount },
            })),
          },
        ],
      },
    );

    const expected = {
      cells: [
        { budget: 100, actual: 120, difference: 20 },
        { budget: 150, actual: 130, difference: -20 },
        { budget: 150, actual: 130, difference: -20 },
      ],
      total: { budget: 150, actual: 130 },
    };
    expect(report.accounts[0]).toMatchObject(expected);
    expect(report.rows[0]).toMatchObject(expected);
    expect(report.totals.total).toMatchObject(expected.total);
  });
});
