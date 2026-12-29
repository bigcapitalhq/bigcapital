import { expect, test } from "@playwright/test";
import { createManualJournalViaApi, fetchAccounts, readApiAuth } from "./_api";

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || "http://localhost:3000";

interface IncomeAndExpenses {
  income: number;
  expenses: number;
}

interface IncomeExpensesResponse extends IncomeAndExpenses {
  currency_code: string;
  history: (IncomeAndExpenses & { date: string })[];
}

test("reports monthly income and expenses for the selected dates", async ({
  request,
}) => {
  const auth = readApiAuth();
  const headers = {
    Authorization: `Bearer ${auth.accessToken}`,
    "organization-id": auth.organizationId,
  };
  const params = { from_date: "2026-01-15", to_date: "2026-03-20" };
  const getIncomeExpenses = async (): Promise<IncomeExpensesResponse> => {
    const response = await request.get(
      `${API_BASE}/api/dashboard/income-and-expenses`,
      { headers, params },
    );
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  };
  const [baseline, accounts] = await Promise.all([
    getIncomeExpenses(),
    fetchAccounts(API_BASE, auth),
  ]);
  const accountId = (name: string) => {
    const account = accounts.find((candidate) => candidate.name === name);
    if (!account) {
      throw new Error(`Missing account ${name}`);
    }
    return account.id;
  };
  const bank = accountId("Bank Account");
  const income = accountId("Sales of Product Income");
  const otherIncome = accountId("Other Income");
  const cost = accountId("Cost of Goods Sold");
  const rent = accountId("Rent");
  const otherExpenses = accountId("Other Expenses");
  const journals = [
    {
      date: "2026-01-14",
      entries: [
        { accountId: bank, debit: 500 },
        { accountId: income, credit: 500 },
      ],
    },
    {
      date: params.from_date,
      entries: [
        { accountId: bank, debit: 1160 },
        { accountId: cost, debit: 150.25 },
        { accountId: rent, debit: 200 },
        { accountId: otherExpenses, debit: 20 },
        { accountId: income, credit: 1450.25 },
        { accountId: otherIncome, credit: 80 },
      ],
    },
    {
      date: params.to_date,
      entries: [
        { accountId: income, debit: 70 },
        { accountId: cost, credit: 25 },
        { accountId: bank, credit: 45 },
      ],
    },
    {
      date: "2026-03-21",
      entries: [
        { accountId: rent, debit: 500 },
        { accountId: bank, credit: 500 },
      ],
    },
  ];
  const journalPrefix = `INCOME-EXPENSES-${Date.now()}`;
  for (const [index, journal] of journals.entries()) {
    await createManualJournalViaApi(API_BASE, auth, {
      ...journal,
      journalNumber: `${journalPrefix}-${index + 1}`,
    });
  }

  const [totals, report] = await Promise.all([
    getIncomeExpenses(),
    request.get(`${API_BASE}/api/reports/profit-loss-sheet`, {
      headers,
      params,
    }),
  ]);
  expect(totals.currency_code).toBe("AED");
  expect(totals.income - baseline.income).toBeCloseTo(1460.25);
  expect(totals.expenses - baseline.expenses).toBeCloseTo(345.25);

  const monthlyChanges = [
    { date: "2026-01-01", income: 1530.25, expenses: 370.25 },
    { date: "2026-02-01", income: 0, expenses: 0 },
    { date: "2026-03-01", income: -70, expenses: -25 },
  ];
  const months = monthlyChanges.map(({ date }) => date);
  expect(baseline.history.map(({ date }) => date)).toEqual(months);
  expect(totals.history.map(({ date }) => date)).toEqual(months);
  monthlyChanges.forEach(({ income, expenses }, index) => {
    const month = totals.history[index];
    const baselineMonth = baseline.history[index];
    expect(month.income - baselineMonth.income).toBeCloseTo(income);
    expect(month.expenses - baselineMonth.expenses).toBeCloseTo(expenses);
  });

  expect(report.ok(), await report.text()).toBeTruthy();
  const { data } = await report.json();
  const netIncome = data.find((row: { id: string }) => row.id === "NET_INCOME");
  expect(totals.income - totals.expenses).toBeCloseTo(netIncome.total.amount);
});
