import { expect, test } from '@playwright/test';
import { createManualJournalViaApi, fetchAccounts, readApiAuth } from './_api';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

test('summarizes cash movements for the selected dates without counting internal transfers', async ({
  request,
}) => {
  const auth = readApiAuth();
  const getCashFlow = async (locale = 'en') => {
    const response = await request.get(`${API_BASE}/api/dashboard/cash-flow`, {
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        'organization-id': auth.organizationId,
        'Accept-Language': locale,
      },
      params: { from_date: '2026-04-01', to_date: '2026-04-04' },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  };
  const baseline = await getCashFlow();
  const accounts = await fetchAccounts(API_BASE, auth);
  const accountId = (name: string) => {
    const account = accounts.find((candidate) => candidate.name === name);
    if (!account) {
      throw new Error(`Missing account ${name}`);
    }
    return account.id;
  };
  const checking = accountId('Bank Account');
  const savings = accountId('Saving Bank Account');
  const equity = accountId('Opening Balance Equity');
  const rent = accountId('Rent');
  const journalPrefix = `CASH-FLOW-${Date.now()}`;

  const journals = [
    { date: '2026-03-31', debit: checking, credit: equity, amount: 200 },
    { date: '2026-04-02', debit: checking, credit: equity, amount: 100 },
    { date: '2026-04-02', debit: rent, credit: checking, amount: 40 },
    { date: '2026-04-02', debit: savings, credit: checking, amount: 30 },
    { date: '2026-04-05', debit: checking, credit: equity, amount: 999 },
  ];
  for (const [index, journal] of journals.entries()) {
    await createManualJournalViaApi(API_BASE, auth, {
      date: journal.date,
      journalNumber: `${journalPrefix}-${index + 1}`,
      entries: [
        { accountId: journal.debit, debit: journal.amount },
        { accountId: journal.credit, credit: journal.amount },
      ],
    });
  }

  const cashFlow = await getCashFlow();
  expect(cashFlow.opening_balance - baseline.opening_balance).toBeCloseTo(200);
  expect(cashFlow.cash_in - baseline.cash_in).toBeCloseTo(100);
  expect(cashFlow.cash_out - baseline.cash_out).toBeCloseTo(40);
  expect(cashFlow.net_change - baseline.net_change).toBeCloseTo(60);
  expect(cashFlow.currency_code).toBe('AED');
  expect(cashFlow.formatted_from_date).toBe('01 Apr 2026');
  expect(cashFlow.formatted_to_date).toBe('04 Apr 2026');

  const formatAmount = new Intl.NumberFormat('en', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format;
  expect(cashFlow.opening_balance_point).toMatchObject({
    date: '2026-04-01',
    balance: cashFlow.opening_balance,
    formatted_axis_date: 'Apr 1',
    formatted_date: 'Apr 1, 2026',
    formatted_balance: `AED${formatAmount(cashFlow.opening_balance)}`,
  });
  const closing = cashFlow.history.at(-1);
  expect(closing.balance - baseline.history.at(-1).balance).toBeCloseTo(260);
  expect(closing).toMatchObject({
    date: '2026-04-04',
    formatted_axis_date: 'Apr 4',
    formatted_date: 'Apr 4, 2026',
    formatted_balance: `AED${formatAmount(closing.balance)}`,
  });

  const arabic = await getCashFlow('ar');
  expect(arabic.history.at(-1)).toMatchObject({
    date: closing.date,
    balance: closing.balance,
    formatted_axis_date: '4 أبريل',
    formatted_date: '4 أبريل 2026',
    formatted_balance: closing.formatted_balance,
  });
});
