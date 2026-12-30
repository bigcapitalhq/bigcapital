import { test, expect, type Locator, type Page } from '@playwright/test';
import { faker } from '@faker-js/faker';
import { readApiAuth } from './_api';

const ACCOUNT_TYPE = 'Expense';

const accountName = () =>
  `${faker.person.fullName()} ${faker.string.alphanumeric(4)}`;

const accountCode = () => faker.string.alphanumeric(5).toUpperCase();

/**
 * Waits until the accounts chart page is loaded.
 */
async function waitForAccountsChart(page: Page) {
  await expect(page.getByTestId('dashboard-topbar').locator('h1')).toHaveText(
    'Accounts Chart',
    { timeout: 30_000 },
  );
  await expect(page.getByTestId('account-row').first()).toBeVisible({
    timeout: 30_000,
  });
}

/**
 * Opens the new account dialog.
 */
async function openNewAccountDialog(page: Page) {
  await page.getByRole('button', { name: 'New Account' }).first().click();

  const dialog = page.getByTestId('account-form-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('account-name-input')).toBeVisible({
    timeout: 30_000,
  });

  return dialog;
}

/**
 * Select the account type through the dialog's dropdown.
 */
async function selectAccountType(page: Page, dialog: Locator, type: string) {
  const button = dialog.getByTestId('account-type-select');
  await button.click();
  await page
    .getByTestId('account-type-option')
    .getByText(type, { exact: true })
    .click();
  await expect(button).toHaveText(type);
}

/**
 * Creates an account through the UI and expects the success toast.
 */
async function createAccount(
  page: Page,
  {
    name,
    code,
    type = ACCOUNT_TYPE,
  }: { name: string; code: string; type?: string },
) {
  const dialog = await openNewAccountDialog(page);

  await dialog.getByTestId('account-name-input').fill(name);
  // Opening the picker blurs and validates the name. Its menu must stay open.
  await selectAccountType(page, dialog, type);
  await dialog.getByTestId('account-code-input').fill(code);
  await dialog.getByRole('button', { name: 'Submit' }).click();

  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(page.getByText(`${code} - ${name}`)).toBeVisible({
    timeout: 15_000,
  });
}

/**
 * Filters the accounts table by the given account name and returns the
 * matching row locator. The accounts table is virtualized so filtering is the
 * only reliable way to surface a specific account row.
 */
async function filterAccountsBy(page: Page, text: string) {
  await page.getByRole('button', { name: /filter|filters applied/i }).click();
  await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === '/api/accounts' &&
        !!url.searchParams.get('stringified_filter_roles')?.includes(text)
      );
    }),
    page.getByPlaceholder('Value').first().fill(text),
  ]);

  const row = page.getByTestId('account-row').filter({ hasText: text }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });

  // Close the filter popover before interacting with the table.
  await page.keyboard.press('Escape');

  return row;
}

/**
 * Deletes the given account row through the context menu and expects the
 * success toast.
 */
async function deleteAccountViaRow(page: Page, row: Locator) {
  await row.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete Account' }).click();

  await expect(page.getByTestId('account-delete-alert')).toBeVisible();
  await page
    .getByRole('alertdialog')
    .filter({ hasText: 'Once you delete this account' })
    .getByRole('button', { name: 'Delete' })
    .click();

  await expect(
    page.getByText('The account has been successfully deleted'),
  ).toBeVisible({ timeout: 15_000 });
}

/** Serves paginated drawer transactions and records the requested pages. */
async function mockAccountTransactions(
  page: Page,
  transactions: Record<string, unknown>[],
) {
  const requests: Record<string, string>[] = [];
  await page.route(
    '**/api/accounts/transactions**',
    /** Returns the requested page and the total across all pages. */
    (route) => {
      const query = Object.fromEntries(
        new URL(route.request().url()).searchParams,
      );
      requests.push(query);
      const pageNumber = Number(query.page);
      const pageSize = Number(query.page_size);
      const start = (pageNumber - 1) * pageSize;
      return route.fulfill({
        json: {
          data: transactions.slice(start, start + pageSize),
          pagination: {
            total: transactions.length,
            page: pageNumber,
            page_size: pageSize,
          },
        },
      });
    },
  );
  return requests;
}

test.describe('accounts chart', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/accounts');
  });

  test('should show the accounts chart page.', async ({ page }) => {
    await waitForAccountsChart(page);

    await expect(
      page.getByRole('button', { name: 'New Account' }),
    ).toBeVisible();
    await expect(
      page.getByTestId('account-row').filter({ hasText: 'Petty Cash' }),
    ).toBeVisible();
  });

  /** Checks the drawer's column widths across currencies and viewport sizes. */
  test('keeps account transaction columns fixed when switching currencies', async ({
    page,
  }) => {
    await waitForAccountsChart(page);
    /** Supplies a debit and a credit with distinct foreign and base amounts. */
    await mockAccountTransactions(page, [
      {
        id: 2,
        date: '2026-01-12',
        formatted_date: '12 Jan 2026',
        transaction_type_formatted: 'Payment Received',
        formatted_fc_debit: '€120.00',
        formatted_debit: '$135.00',
      },
      {
        id: 1,
        date: '2026-01-11',
        formatted_date: '11 Jan 2026',
        transaction_type_formatted: 'Expense',
        formatted_fc_credit: '€25.00',
        formatted_credit: '$28.00',
      },
    ]);
    await page.getByTestId('account-row').first().click();

    const drawer = page.locator('.drawer-portal');
    const currency = drawer.getByRole('radiogroup', { name: 'Currency' });
    const fcy = currency.getByRole('radio', { name: 'FCY' });
    const bcy = currency.getByRole('radio', { name: 'BCY' });
    const table = drawer.getByRole('region', { name: 'Transactions' });
    const headers = table
      .locator('.bp6-table-column-header-cell')
      .filter({ hasText: /\S/ });
    await expect(headers).toHaveText([
      'Transaction date',
      'Transaction type',
      'Debit',
      'Credit',
    ]);
    await expect(fcy).toBeChecked();
    await expect(table).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(table.locator('.bp6-text-muted')).toHaveText([
      'Payment Received',
      'Expense',
    ]);
    await expect(table.getByText('€120.00')).toBeVisible();
    await expect(table.getByText('€25.00')).toBeVisible();
    await expect(
      table.locator('.bp6-table-cell-ghost-row').first(),
    ).toBeVisible();
    await expect(
      table.locator('.bp6-table-resize-vertical:visible'),
    ).toHaveCount(0);

    /** Measures only the data columns, excluding Blueprint's filler cells. */
    function widths(elements: Element[]) {
      return elements.map(
        /** Measures the layout width independently of the drawer animation. */
        (element) => element.clientWidth,
      );
    }
    const initialWidths = await headers.evaluateAll(widths);
    await page.setViewportSize({ width: 1024, height: 768 });
    await bcy.click();
    await expect(bcy).toBeChecked();
    await expect(table.getByText('$135.00')).toBeVisible();
    await expect(table.getByText('$28.00')).toBeVisible();
    expect(await headers.evaluateAll(widths)).toEqual(initialWidths);

    await bcy.press('ArrowLeft');
    await expect(fcy).toBeChecked();
    await expect(table.getByText('€120.00')).toBeVisible();
  });

  /** Keeps the account details open as scrolling automatically loads more rows. */
  test('scrolls only the transactions inside the account drawer and loads older entries', async ({
    page,
  }) => {
    await waitForAccountsChart(page);
    const account = page.getByTestId('account-row').first();
    const accountId = await account.getAttribute('data-account-id');
    const transactions = Array.from(
      { length: 100 },
      /** Gives postings with a shared date and reference distinct IDs and labels. */
      (_, index) => ({
        id: 100 - index,
        transaction_id: 42,
        date: '2026-01-12',
        formatted_date: '12 Jan 2026',
        transaction_type_formatted: `Journal ${index + 1}`,
      }),
    );
    const requests = await mockAccountTransactions(page, transactions);
    await account.click();

    const drawer = page.locator('.drawer-portal .account-drawer');
    const table = drawer.getByRole('region', { name: 'Transactions' });
    const viewMore = drawer.getByText(/view more transactions/i);
    const viewport = table.locator(
      '.bp6-table-quadrant-main > .bp6-table-quadrant-scroll-container',
    );
    /** Scrolls to the end even when the last row is virtualized. */
    function scrollToBottom(element: Element) {
      element.scrollTop = element.scrollHeight;
    }
    /** Matches a single posting without also matching longer journal numbers. */
    function journal(index: number) {
      return table.getByText(`Journal ${index}`, { exact: true });
    }
    const firstPage = { account_id: accountId, page: '1', page_size: '50' };
    await expect(journal(1)).toBeInViewport();
    await expect(viewMore).toHaveCount(0);
    await expect(journal(50)).not.toBeAttached();
    expect(requests).toEqual([firstPage]);

    await viewport.evaluate(scrollToBottom);
    await expect(journal(51)).toBeVisible();
    await expect(journal(50)).toBeInViewport();
    expect(requests).toHaveLength(2);

    await viewport.evaluate(scrollToBottom);
    await expect(journal(100)).toBeInViewport();
    await expect(journal(1)).not.toBeAttached();
    await expect(drawer.getByText('Closing Balance')).toBeInViewport();
    await expect(drawer.getByRole('radio', { name: 'FCY' })).toBeInViewport();
    await expect(table.getByTitle('Transaction date')).toBeInViewport();
    await expect(viewMore).toHaveCount(0);
    expect(requests).toEqual([firstPage, { ...firstPage, page: '2' }]);
    await expect(drawer).toBeVisible();
  });

  test('should validate the required fields of the new account dialog.', async ({
    page,
  }) => {
    await waitForAccountsChart(page);

    const dialog = await openNewAccountDialog(page);
    const name = dialog.getByTestId('account-name-input');
    await expect(name).toHaveAccessibleDescription(/unique name/);
    await dialog.getByRole('button', { name: 'Submit' }).click();

    await expect(dialog).toContainText('Account name is a required field');
    await expect(dialog).toContainText('Account Type is a required field');
    await expect(name).toHaveAccessibleDescription(/required field/);

    await name.fill('Office Supplies');
    await expect(name).toHaveAccessibleDescription(/unique name/);
    await selectAccountType(page, dialog, 'Expense');
    await expect(
      dialog.getByTestId('account-type-select'),
    ).toHaveAccessibleDescription(/appears in reports/);
  });

  /** Checks that only a change of account type resets the currency and parent. */
  test('keeps dependent fields in sync with the account type', async ({
    page,
  }) => {
    await waitForAccountsChart(page);
    const dialog = await openNewAccountDialog(page);
    const picker = dialog.getByTestId('account-type-select');
    const currency = dialog.getByRole('button', { name: 'Currency' });
    const parent = dialog.getByRole('button', { name: 'Parent Account' });
    const list = page.getByRole('listbox');

    await selectAccountType(page, dialog, 'Bank');
    await currency.click();
    await list.getByText('USD', { exact: true }).click();
    await dialog.getByText('Sub account?', { exact: true }).click();
    await parent.click();
    await list.getByText('Bank Account', { exact: true }).click();

    await picker.click();
    const filter = page.getByRole('combobox', { expanded: true });
    await filter.fill('unmatched account type');
    await expect(page.getByTestId('account-type-option')).toHaveCount(0);
    await filter.press('Enter');
    await expect(filter).toBeVisible();
    await filter.press('Escape');
    await selectAccountType(page, dialog, 'Bank');
    await expect(currency).toHaveText('US Dollar');
    await expect(parent).toHaveText('Bank Account');

    await selectAccountType(page, dialog, 'Expense');
    await expect(currency).toBeHidden();
    await expect(parent).toHaveText(/Select Parent Account/);
    await parent.click();
    await expect(
      list.getByText('Depreciation Expense', { exact: true }),
    ).toBeVisible();
    await expect(list.getByText('Bank Account', { exact: true })).toHaveCount(
      0,
    );
  });

  /** Checks the picker help and the cursor position of the corresponding report tooltip. */
  test('explains account types and report rows on hover', async ({ page }) => {
    await waitForAccountsChart(page);
    const dialog = await openNewAccountDialog(page);
    const picker = dialog.getByTestId('account-type-select');
    const tooltip = page.getByRole('tooltip');

    await picker.click();
    const bank = page.getByTestId('account-type-option').getByText('Bank', {
      exact: true,
    });
    await bank.hover();
    await expect(tooltip).toContainText('deposits');
    await bank.click();
    await expect(tooltip).toBeHidden();
    await expect(picker).toHaveAccessibleDescription(/appears in reports/);

    const assets = dialog.getByText('Current assets', { exact: true });
    await assets.hover({ position: { x: 20, y: 10 } });
    await expect(tooltip).toContainText('unpaid customer invoices');
    const row = await assets.boundingBox();
    const start = await tooltip.boundingBox();
    expect(start!.x).toBeGreaterThan(row!.x + 20);
    await assets.hover({ position: { x: 120, y: 10 } });
    await expect
      .poll(
        /**
         * Read the tooltip position after Blueprint updates its placement.
         */
        async () => (await tooltip.boundingBox())?.x,
      )
      .toBeGreaterThan(start!.x + 50);

    await dialog.getByText('Gross profit', { exact: true }).hover();
    await expect(tooltip).toContainText('sales income minus');
    await expect(picker).toHaveText('Bank');
    await dialog.getByTestId('account-name-input').hover();
    await expect(tooltip).toBeHidden();

    await picker.click();
    const filter = page.getByRole('combobox', { expanded: true });
    await filter.fill('receiv');
    await filter.press('Enter');
    await expect(picker).toHaveText('Accounts Receivable');
  });

  /** Checks that changing the type moves the highlight without shifting the sheets. */
  test('shows how the selected account type affects reports', async ({
    page,
  }) => {
    await waitForAccountsChart(page);
    const dialog = await openNewAccountDialog(page);
    const picker = dialog.getByTestId('account-type-select');
    const guide = dialog.getByRole('complementary');
    const profitAndLoss = guide.getByRole('region', { name: 'Profit & Loss' });
    const balanceSheet = guide.getByRole('region', { name: 'Balance Sheet' });
    const activeRow = '[aria-current="true"]';
    const title = guide.getByRole('heading', { level: 3 });

    /**
     * Measure spacing relative to the title so the dialog can recenter.
     */
    const sheetGap = async () => {
      const [heading, sheet] = await Promise.all([
        title.boundingBox(),
        profitAndLoss.boundingBox(),
      ]);
      return sheet!.y - heading!.y - heading!.height;
    };

    await expect(picker).toHaveAccessibleDescription(/appears in reports/);
    await expect(guide.locator(activeRow)).toHaveCount(0);
    await expect(profitAndLoss).toBeVisible();
    await expect(balanceSheet).toBeVisible();
    await expect(title).toHaveText('Where this account appears in reports');
    await expect.poll(sheetGap).toBeCloseTo(22, 1);

    await selectAccountType(page, dialog, 'Cost of Goods Sold');
    await expect(profitAndLoss.locator(activeRow)).toContainText(
      'Cost of sales',
    );

    await selectAccountType(page, dialog, 'Other Income');
    await expect(profitAndLoss.locator(activeRow)).toContainText(
      'Other Income',
    );

    await selectAccountType(page, dialog, 'Long Term Liability');
    await expect(profitAndLoss.locator(activeRow)).toHaveCount(0);
    await expect(balanceSheet.locator(activeRow)).toHaveText(
      'Long-term liabilities',
    );
    await expect.poll(sheetGap).toBeCloseTo(22, 1);
  });

  test('should create an account successfully.', async ({ page }) => {
    await waitForAccountsChart(page);

    const name = accountName();
    const code = accountCode();

    await createAccount(page, { name, code });

    const row = await filterAccountsBy(page, name);
    const id = await row.getAttribute('data-account-id');
    await expect(
      page.locator(`[data-account-id="${id}"]`).getByText(code, { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
  });

  test('search and filters show a matching sub-account with its full parent chain', async ({
    page,
    request,
  }) => {
    const auth = readApiAuth();
    /**
     * Creates a chart entry with an optional parent for this hierarchy.
     */
    const addAccount = async (name: string, parentAccountId?: number) => {
      const code = accountCode();
      const response = await request.post('/api/accounts', {
        headers: {
          authorization: `Bearer ${auth.accessToken}`,
          'organization-id': auth.organizationId,
        },
        data: {
          name,
          code,
          account_type: 'cash',
          parent_account_id: parentAccountId,
        },
      });
      await expect(response).toBeOK();
      return { id: (await response.json()).id, name, code };
    };

    const suffix = faker.string.alphanumeric(8);
    const root = await addAccount(`Reserves ${suffix}`);
    const parent = await addAccount(`Deposits ${suffix}`, root.id);
    const child = await addAccount(`Payroll ${suffix}`, parent.id);
    await addAccount(`Savings ${suffix}`, parent.id);

    await waitForAccountsChart(page);
    const search = page
      .locator('.dashboard__actions-bar')
      .getByRole('button', { name: 'Search...', exact: true });
    const input = page.getByRole('searchbox', { name: 'Search...' });
    const rows = page.getByTestId('account-row');
    const path = [root.name, parent.name, child.name];

    await search.click();
    await input.fill(child.code);
    await expect(rows).toHaveText(path);

    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Collapse all accounts' }).click();
    await expect(rows).toHaveText([root.name]);
    await search.click();
    await input.fill(child.name);
    await expect(rows).toHaveText(path);

    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(rows.filter({ hasText: child.name })).toBeHidden();
    await expect(
      page.getByRole('button', { name: 'Expand all accounts' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await filterAccountsBy(page, child.name);
    await expect(rows).toHaveText(path);
  });

  test('opens and bulk-selects the intended child account', async ({ page }) => {
    await waitForAccountsChart(page);
    const name = accountName();
    const childName = `${name} child`;
    await createAccount(page, { name, code: accountCode() });
    const parent = await filterAccountsBy(page, name);
    await parent.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'New Child Account' }).click();

    const dialog = page.getByTestId('account-form-dialog');
    await dialog.getByTestId('account-name-input').fill(childName);
    await dialog.getByTestId('account-code-input').fill(accountCode());
    await dialog.getByRole('button', { name: 'Submit' }).click();
    await expect(dialog).toBeHidden();

    const child = page.getByTestId('account-row').filter({ hasText: childName });
    await expect(child).toBeVisible();
    await parent.getByRole('button', { name: /collapse row/i }).click();
    await expect(child).toBeHidden();
    await parent.getByRole('button', { name: /expand row/i }).click();
    await expect(child).toBeVisible();
    await expect(page.locator('.drawer-portal')).toBeHidden();
    await page.getByRole('button', { name: 'Collapse all accounts' }).click();
    await expect(child).toBeHidden();
    await page.getByRole('button', { name: 'Expand all accounts' }).click();
    await expect(child).toBeVisible();

    const id = await child.getAttribute('data-account-id');
    const [details] = await Promise.all([
      page.waitForResponse(
        (response) => new URL(response.url()).pathname === `/api/accounts/${id}`,
      ),
      child.click(),
    ]);
    expect(details.ok()).toBeTruthy();
    await expect(page.locator('.drawer-portal')).toContainText(childName);
    await page.keyboard.press('Escape');

    const childCheckbox = page.getByRole('checkbox', {
      name: 'Select row 2',
      exact: true,
    });
    await childCheckbox.press('Space');
    await expect(childCheckbox).toBeChecked();
    await page.getByRole('button', { name: 'Inactivate', exact: true }).click();
    const [bulkRequest] = await Promise.all([
      page.waitForRequest('**/api/accounts/bulk-inactivate'),
      page.getByRole('button', { name: 'Inactivate (1)', exact: true }).click(),
    ]);
    expect(bulkRequest.postDataJSON().ids).toEqual([Number(id)]);
    await expect(parent).toBeVisible();
    await expect(child).toBeHidden();
  });

  test('should edit an account successfully.', async ({ page }) => {
    await waitForAccountsChart(page);

    const name = accountName();
    const newName = accountName();
    const code = accountCode();

    await createAccount(page, { name, code });

    const row = await filterAccountsBy(page, name);
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit Account' }).click();

    const dialog = page.getByTestId('account-form-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('account-name-input')).toHaveValue(name, {
      timeout: 30_000,
    });
    await expect(
      dialog.getByTestId('account-type-select'),
    ).toHaveAccessibleDescription(/appears in reports/);
    await expect(
      dialog.getByRole('complementary').locator('[aria-current="true"]'),
    ).toContainText('Expenses');

    await dialog.getByTestId('account-name-input').fill(newName);
    await dialog.getByRole('button', { name: 'Edit' }).click();

    await expect(dialog).toBeHidden({ timeout: 30_000 });
    await expect(page.getByText(`${code} - ${newName}`)).toBeVisible({
      timeout: 15_000,
    });

    await filterAccountsBy(page, newName);
  });

  test('should delete an account successfully.', async ({ page }) => {
    await waitForAccountsChart(page);

    const name = accountName();
    const code = accountCode();

    await createAccount(page, { name, code });

    const row = await filterAccountsBy(page, name);
    await deleteAccountViaRow(page, row);
  });
});
