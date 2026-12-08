import { expect, test } from '@playwright/test';
import { fetchAccounts, readApiAuth } from './_api';

const apiBase = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

test('loads the selected bank account details and saves widget changes to organization settings', async ({
  page,
  request,
}) => {
  const auth = readApiAuth();
  const headers = {
    authorization: `Bearer ${auth.accessToken}`,
    'organization-id': auth.organizationId,
  };
  const accounts = await fetchAccounts(apiBase, auth);
  const primary = accounts.find(({ name }) => name === 'Bank Account');
  const secondary = accounts.find(({ name }) => name === 'Saving Bank Account');
  if (!primary || !secondary)
    throw new Error('Seeded bank accounts are missing');

  const primarySetting = {
    group: 'homepage',
    key: 'primary_bank_account_id',
    value: primary.id,
  };
  const secondarySetting = {
    group: 'homepage',
    key: 'secondary_bank_account_id',
    value: secondary.id,
  };
  const readSettings = async () => {
    const response = await request.get(`${apiBase}/api/settings`, { headers });
    await expect(response).toBeOK();
    return response.json();
  };
  expect(await readSettings()).toEqual(
    expect.arrayContaining([primarySetting, secondarySetting]),
  );

  const payrollName = `Payroll ${Date.now()}`;
  const created = await request.post(`${apiBase}/api/accounts`, {
    headers,
    data: { name: payrollName, account_type: 'bank', active: true },
  });
  await expect(created).toBeOK();
  const { id: payrollId } = await created.json();

  try {
    const bankBalances = new Map([
      [primary.id, 125.5],
      [secondary.id, 250.75],
      [payrollId, 625.25],
    ]);
    const requestedAccountIds = new Set<number>();

    await page.route(/\/api\/banking\/accounts\/\d+$/, async (route) => {
      const request = route.request();
      expect(request.method()).toBe('GET');
      const accountId = Number(
        new URL(request.url()).pathname.split('/').pop(),
      );
      requestedAccountIds.add(accountId);

      const bankBalance = bankBalances.get(accountId);
      if (bankBalance === undefined) {
        await route.fallback();
        return;
      }

      const response = await route.fetch();
      await expect(response).toBeOK();
      await route.fulfill({
        response,
        json: {
          ...(await response.json()),
          bank_balance: bankBalance,
          amount: 100,
          currency_code: 'USD',
        },
      });
    });

    await page.route('**/api/banking/accounts', async (route) => {
      const response = await route.fetch();
      const bankAccounts: Array<Record<string, unknown>> =
        await response.json();
      await route.fulfill({
        response,
        json: [
          ...bankAccounts.map((account) => ({
            ...account,
            bank_balance: 0,
            amount: 0,
          })),
          ...Array.from({ length: 75 }, (_, index) => ({
            id: 10_000 + index,
            name: `Operating account ${index + 1}`,
            account_type: 'bank',
            active: true,
          })),
        ],
      });
    });

    await page.goto('/');
    const dashboard = page.getByRole('main', { name: 'Accounting dashboard' });
    const primaryCard = dashboard.getByRole('region', {
      name: primary.name,
      exact: true,
    });
    const secondaryCard = dashboard.getByRole('region', {
      name: secondary.name,
      exact: true,
    });
    const payroll = dashboard.getByRole('region', { name: payrollName });
    await expect(
      dashboard.getByRole('heading', { level: 2 }).first(),
    ).toHaveText(primary.name);
    await expect(
      primaryCard.getByText('$125.50', { exact: true }),
    ).toBeVisible();
    await expect(
      primaryCard.getByText('$100.00', { exact: true }),
    ).toBeVisible();
    await expect(
      primaryCard.getByText('$25.50', { exact: true }),
    ).toBeVisible();
    await expect(
      secondaryCard.getByText('$250.75', { exact: true }),
    ).toBeVisible();
    await expect(payroll).toBeHidden();
    expect(requestedAccountIds).toEqual(new Set([primary.id, secondary.id]));

    await primaryCard
      .getByRole('button', { name: `${primary.name} actions` })
      .click();
    await page.getByRole('menuitem', { name: 'Change bank account' }).click();
    const picker = page.getByRole('dialog', { name: 'Change bank account' });
    const select = picker.getByLabel('Bank account', { exact: true });
    await expect(select).toHaveText(primary.name);
    await expect(select).toBeFocused();
    await select.click();
    const options = page.getByRole('listbox', { name: 'Bank accounts' });
    await expect(options.getByRole('option', { selected: true })).toContainText(
      primary.name,
    );
    await page
      .getByRole('combobox', { name: 'Search bank accounts' })
      .fill('payr');
    await expect(options.getByRole('option')).toHaveCount(1);
    const saved = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/settings' &&
        response.request().method() === 'PUT',
    );
    await options.getByRole('option', { name: payrollName }).click();
    expect((await saved).ok()).toBe(true);

    await expect(picker).toBeHidden();
    await expect(
      payroll.getByRole('button', { name: `${payrollName} actions` }),
    ).toBeFocused();
    await expect(primaryCard).toBeHidden();
    await expect(payroll.getByText('$625.25', { exact: true })).toBeVisible();
    await expect(
      secondaryCard.getByText('$250.75', { exact: true }),
    ).toBeVisible();
    expect(requestedAccountIds).toEqual(
      new Set([primary.id, secondary.id, payrollId]),
    );
    expect(await readSettings()).toEqual(
      expect.arrayContaining([
        { ...primarySetting, value: payrollId },
        secondarySetting,
      ]),
    );

    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await expect(
      dashboard.getByRole('heading', { level: 2 }).first(),
    ).toHaveText(payrollName);
    await payroll
      .getByRole('button', { name: `${payrollName} actions` })
      .click();
    await page
      .getByRole('menuitem', { name: 'View account transactions' })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/cashflow-accounts/${payrollId}/transactions$`),
    );
  } finally {
    const restored = await request.put(`${apiBase}/api/settings`, {
      headers,
      data: { options: [primarySetting] },
    });
    const deleted = await request.delete(
      `${apiBase}/api/accounts/${payrollId}`,
      { headers },
    );
    await expect(restored).toBeOK();
    await expect(deleted).toBeOK();
  }
});
