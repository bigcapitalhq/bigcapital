import { expect, test } from '@playwright/test';
import { createManualJournalViaApi, fetchAccounts, readApiAuth } from './_api';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

test('reports monthly net profit and the selected comparison period', async ({
  request,
}) => {
  const auth = readApiAuth();
  const headers = {
    Authorization: `Bearer ${auth.accessToken}`,
    'organization-id': auth.organizationId,
  };
  const dates = { from_date: '2026-05-01', to_date: '2026-06-30' };
  const comparisons = [
    {
      comparison: 'previous_period',
      from: '2026-03-01',
      to: '2026-04-30',
      change: -40,
    },
    {
      comparison: 'previous_week',
      from: '2026-04-24',
      to: '2026-06-23',
      change: 210,
    },
    {
      comparison: 'previous_month',
      from: '2026-04-01',
      to: '2026-05-30',
      change: 170,
    },
    {
      comparison: 'previous_year',
      from: '2025-05-01',
      to: '2025-06-30',
      change: 80,
    },
  ];
  const getProfit = async (comparison: string) => {
    const response = await request.get(`${API_BASE}/api/dashboard/net-profit`, {
      headers,
      params: { ...dates, comparison },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  };
  const baseline = await Promise.all(
    comparisons.map(({ comparison }) => getProfit(comparison)),
  );

  const accounts = await fetchAccounts(API_BASE, auth);
  const accountId = (name: string) => {
    const account = accounts.find((candidate) => candidate.name === name);
    if (!account) {
      throw new Error(`Missing account ${name}`);
    }
    return account.id;
  };
  const bank = accountId('Bank Account');
  const income = accountId('Sales of Product Income');
  const cost = accountId('Cost of Goods Sold');
  const rent = accountId('Rent');
  const equity = accountId('Opening Balance Equity');
  const journals = [
    {
      date: '2026-04-10',
      entries: [
        { accountId: rent, debit: 40 },
        { accountId: bank, credit: 40 },
      ],
    },
    {
      date: '2026-05-15',
      entries: [
        { accountId: bank, debit: 810 },
        { accountId: cost, debit: 40 },
        { accountId: income, credit: 250 },
        { accountId: equity, credit: 600 },
      ],
    },
    {
      date: '2026-06-29',
      entries: [
        { accountId: rent, debit: 260 },
        { accountId: bank, credit: 260 },
      ],
    },
    {
      date: '2026-07-01',
      entries: [
        { accountId: bank, debit: 999 },
        { accountId: income, credit: 999 },
      ],
    },
    {
      date: '2025-05-11',
      entries: [
        { accountId: bank, debit: 80 },
        { accountId: income, credit: 80 },
      ],
    },
  ];
  const journalPrefix = `NET-PROFIT-${Date.now()}`;
  for (const [index, journal] of journals.entries()) {
    await createManualJournalViaApi(API_BASE, auth, {
      ...journal,
      journalNumber: `${journalPrefix}-${index + 1}`,
    });
  }

  const results = await Promise.all(
    comparisons.map(({ comparison }) => getProfit(comparison)),
  );
  comparisons.forEach(({ from, to, change }, index) => {
    const profit = results[index];
    expect(profit.comparison_from_date).toBe(from);
    expect(profit.comparison_to_date).toBe(to);
    expect(profit.current - baseline[index].current).toBeCloseTo(-50);
    expect(profit.previous - baseline[index].previous).toBeCloseTo(change);
    expect(profit.currency_code).toBe('AED');
  });
  for (const [date, change] of [
    ['2026-05-01', 210],
    ['2026-06-01', -260],
  ] as const) {
    const history = (result: (typeof results)[number]) =>
      result.history.find((point: { date: string }) => point.date === date)
        ?.amount ?? 0;
    expect(history(results[0]) - history(baseline[0])).toBeCloseTo(change);
  }
  const report = await request.get(
    `${API_BASE}/api/reports/profit-loss-sheet`,
    { headers, params: dates },
  );
  expect(report.ok(), await report.text()).toBeTruthy();
  const { data } = await report.json();
  const netIncome = data.find((row: { id: string }) => row.id === 'NET_INCOME');
  expect(results[0].current).toBeCloseTo(netIncome.total.amount);
});
