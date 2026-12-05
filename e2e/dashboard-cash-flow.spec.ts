import { expect, test } from '@playwright/test';
import { createManualJournalViaApi, fetchAccounts, readApiAuth } from './_api';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

test('summarizes cash movements for the selected dates without counting internal transfers', async ({
  request,
}) => {
  const auth = readApiAuth();
  const getCashFlow = async () => {
    const response = await request.get(`${API_BASE}/api/dashboard/cash-flow`, {
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        'organization-id': auth.organizationId,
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
  expect(cashFlow.history.at(-1).date).toBe('2026-04-04');
  expect(
    cashFlow.history.at(-1).balance - baseline.history.at(-1).balance,
  ).toBeCloseTo(260);
});
