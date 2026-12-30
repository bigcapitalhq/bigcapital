import { test, expect, type Page } from '@playwright/test';
import { faker } from '@faker-js/faker';
import {
  createCustomerViaApi,
  createDeliveredInvoiceViaApi,
  createExpenseViaApi,
  createItemViaApi,
  createOpenedBillViaApi,
  createTaxRateViaApi,
  createVendorViaApi,
  enableEnterpriseForTests,
  findCustomerIdByName,
  findItemIdByName,
  findVendorIdByName,
  formatLocalDate,
  readApiAuth,
} from './_api';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

// Unique names so reseeding within a run never collides with existing rows.
const CUSTOMER_NAME = `E2E Customer ${faker.string.alphanumeric(6)}`;
const VENDOR_NAME = `E2E Vendor ${faker.string.alphanumeric(6)}`;
const ITEM_NAME = `E2E Item ${faker.string.alphanumeric(6)}`;
const TAX_RATE_NAME = `E2E VAT ${faker.string.alphanumeric(4)}`;
const TAX_RATE_CODE = `VAT-${faker.string.alphanumeric(4)}`;
const EXPENSE_REFERENCE = `RPT-${faker.string.alphanumeric(6).toUpperCase()}`;

/**
 * Waits until the report page is loaded (topbar title).
 */
async function waitForReportPage(page: Page, title: string) {
  await expect(page.getByTestId('dashboard-topbar').locator('h1')).toHaveText(
    title,
    { timeout: 30_000 },
  );
}

/**
 * Waits until the report table renders at least one data row.
 */
async function waitForReportRows(page: Page, prefix: string) {
  await expect(
    page.getByTestId(new RegExp(`^${prefix}-row--`)).first(),
  ).toBeVisible({ timeout: 30_000 });
}

test.describe('financial reports', () => {
  test.beforeAll(async () => {
    const auth = readApiAuth();

    // Seeds a "kitchen-sink" dataset so every report category renders rows:
    // an expense for the ledger, a customer/vendor pair, an inventory
    // item, a non-zero tax rate, an opened bill (purchase + inventory IN lot)
    // and a delivered invoice (sale + inventory OUT lot + tax payable).

    await createExpenseViaApi(API_BASE, auth, {
      referenceNo: EXPENSE_REFERENCE,
      amount: faker.number.int({ min: 1000, max: 50000 }),
    });

    const customerResult = await createCustomerViaApi(API_BASE, auth, {
      displayName: CUSTOMER_NAME,
    });
    const vendorResult = await createVendorViaApi(API_BASE, auth, {
      displayName: VENDOR_NAME,
    });

    // An inventory item drives the sales/purchases-by-items + inventory
    // valuation/item-details reports (they only count inventory transactions).
    const itemResult = await createItemViaApi(API_BASE, auth, {
      name: ITEM_NAME,
      type: 'inventory',
    });
    const itemId =
      itemResult?.id ?? (await findItemIdByName(API_BASE, auth, ITEM_NAME));
    const taxRate = await createTaxRateViaApi(API_BASE, auth, {
      name: TAX_RATE_NAME,
      code: TAX_RATE_CODE,
      rate: 10,
    });

    const customerId =
      customerResult?.id ??
      (await findCustomerIdByName(API_BASE, auth, CUSTOMER_NAME));
    const vendorId =
      vendorResult?.id ??
      (await findVendorIdByName(API_BASE, auth, VENDOR_NAME));

    // Purchase first so the inventory IN lot precedes the sale OUT lot.
    await createOpenedBillViaApi(API_BASE, auth, {
      vendorId,
      itemId,
      rate: 40,
      quantity: 5,
    });
    await createDeliveredInvoiceViaApi(API_BASE, auth, {
      customerId,
      itemId,
      rate: 100,
      quantity: 2,
      taxRateId: taxRate?.id,
    });
  });

  test('should render the Trial Balance Sheet report.', async ({ page }) => {
    await page.goto('/financial-reports/trial-balance-sheet');
    await waitForReportPage(page, 'Trial Balance Sheet');
    await waitForReportRows(page, 'trial-balance');
  });

  test('should default trial balance to the cash preference and allow an accrual override.', async ({
    page,
  }) => {
    // Set the preference for this browser without changing the shared test organization.
    await page.route('**/api/settings', async (route) => {
      const response = await route.fetch();
      const settings = await response.json();
      const cashBasis = {
        group: 'organization',
        key: 'accounting_basis',
        value: 'cash',
      };
      await route.fulfill({ response, json: [...settings, cashBasis] });
    });

    await page.goto('/financial-reports/trial-balance-sheet');
    await waitForReportPage(page, 'Trial Balance Sheet');
    await waitForReportRows(page, 'trial-balance');

    await expect(
      page.getByTestId('financial-sheet-accounting-basis'),
    ).toContainText('Cash');

    await page.getByRole('button', { name: 'Customize Report' }).click();

    const drawer = page.getByTestId('financial-report-drawer');
    await expect(drawer).toBeVisible({ timeout: 15_000 });
    await expect(drawer.getByRole('radio', { name: 'Cash' })).toBeChecked();
    await expect(drawer.getByRole('radio', { name: 'Accrual' })).toBeVisible();

    // Click the radio directly (some environments inject the TanStack Query
    // Devtools overlay which intercepts pointer events; element.click()
    // bypasses it and still fires the React change event that updates the
    // form).
    await drawer
      .getByRole('radio', { name: 'Accrual' })
      .evaluate((el) => (el as HTMLInputElement).click());
    await expect(drawer.getByRole('radio', { name: 'Accrual' })).toBeChecked();

    // Submit the form directly for the same reason as the radio above.
    await drawer
      .getByRole('button', { name: 'Calculate report' })
      .evaluate((el) => (el as HTMLButtonElement).click());

    await expect(page).toHaveURL(/basis=accrual/);
    await expect(
      page.getByTestId('financial-sheet-accounting-basis'),
    ).toContainText('Accrual', { timeout: 30_000 });
  });

  test('General Ledger expands accounts and keeps the balance borders', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 960 });
    await page.goto('/financial-reports/general-ledger');
    await waitForReportPage(page, 'General Ledger');
    await waitForReportRows(page, 'general-ledger');

    const ledger = page.locator('#general-ledger');
    const account = ledger.getByTestId('general-ledger-row--ACCOUNT').first();
    const toggle = account.getByTestId('expand-toggle');
    const balance = ledger
      .locator('.row_type--ACCOUNT.running_balance .cell-inner')
      .first();
    const closing = ledger.getByTestId('general-ledger-row--CLOSING_BALANCE');
    const ghost = ledger.locator('.bp6-table-cell-ghost').first();

    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(balance).toBeHidden();
    await expect(ghost).toBeInViewport();
    for (const cell of [account, ghost]) {
      await expect(cell).toHaveCSS('height', '28px');
      await expect(cell).toHaveCSS('border-bottom-width', '0px');
      // Blueprint normally draws horizontal grid lines with inset shadows.
      await expect(cell).not.toHaveCSS('box-shadow', / 0px -1px /);
    }

    await toggle.click();
    await expect(balance).toBeVisible();
    await ledger.getByRole('button', { name: 'Expand all accounts' }).click();
    await expect(balance).toBeHidden();
    await expect(closing.first()).toHaveCSS('border-top-width', '1px');
    await ledger.getByRole('button', { name: 'Collapse all accounts' }).click();
    await expect(closing).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(ledger.locator('.date.bp6-table-last-in-column')).toHaveCSS(
      'border-bottom-width',
      '1px',
    );
  });

  test('Expense Details filters by date and type and opens the expense', async ({
    page,
  }) => {
    await page.goto('/financial-reports/expense-details');
    await waitForReportPage(page, 'Expense Details');
    await waitForReportRows(page, 'expense-details');

    await page.getByRole('button', { name: 'Customize Report' }).click();
    const drawer = page.getByTestId('financial-report-drawer');
    await drawer.locator('#report-date-range').selectOption('today');
    await drawer.locator('#expense-transaction-type').selectOption('Expense');
    await drawer.getByRole('button', { name: 'Calculate report' }).click();

    const today = formatLocalDate();
    await expect(page).toHaveURL(
      new RegExp(`fromDate=${today}&toDate=${today}&transactionType=Expense`),
    );
    const row = page
      .getByTestId(/^expense-details-row--TRANSACTION--/)
      .filter({ hasText: EXPENSE_REFERENCE });
    await expect(row).toContainText('Rent');
    await expect(row).toContainText('Petty Cash');
    const total = page.getByTestId('expense-details-row--TOTAL--total');
    await expect(total).toContainText('Total');
    await expect(total.getByRole('button')).toHaveCount(0);
    await expect(
      page.getByTestId('expense-details-cell--TOTAL--total--amount'),
    ).toContainText(/\d/);
    await row.getByRole('button', { name: 'Expense', exact: true }).click();
    await expect(
      page.getByText(EXPENSE_REFERENCE, { exact: true }),
    ).toHaveCount(2);
  });

  test('should render the Profit/Loss Sheet report.', async ({ page }) => {
    await page.goto('/financial-reports/profit-loss-sheet');
    await waitForReportPage(page, 'Profit/Loss Sheet');
    await waitForReportRows(page, 'profit-loss');
  });

  test('Journal Sheet draws a bottom border only after the final row', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 840 });
    await page.goto('/financial-reports/journal-sheet');
    await waitForReportPage(page, 'Journal Sheet');
    await waitForReportRows(page, 'journal');

    const entry = page.getByTestId('journal-row--ENTRY').first();
    const total = page.getByTestId('journal-row--TOTAL').first();
    const ghost = page.locator('#journal .bp6-table-cell-ghost').first();
    await expect(ghost).toBeInViewport();
    await expect(entry).toHaveCSS('height', '28px');
    await expect(total).toHaveCSS('font-weight', '600');
    for (const cell of [entry, total, ghost]) {
      await expect(cell).toHaveCSS('border-bottom-width', '0px');
      // Blueprint's default horizontal grid line is a 1px inset shadow.
      await expect(cell).not.toHaveCSS('box-shadow', / 0px -1px /);
    }

    // Only the final spacer closes the table, even when rows are virtualized.
    await page
      .getByTestId('financial-sheet-accounting-basis')
      .scrollIntoViewIfNeeded();
    await expect(page.getByTestId('journal-row--').last()).toHaveCSS(
      'border-bottom-width',
      '1px',
    );
  });

  test('should customize the journal report accounting basis through the filter drawer.', async ({
    page,
  }) => {
    await page.goto('/financial-reports/journal-sheet');
    await waitForReportPage(page, 'Journal Sheet');
    await waitForReportRows(page, 'journal');

    await expect(
      page.getByTestId('financial-sheet-accounting-basis'),
    ).toContainText('Accrual');

    await page.getByRole('button', { name: 'Customize Report' }).click();

    const drawer = page.getByTestId('financial-report-drawer');
    await expect(drawer).toBeVisible({ timeout: 15_000 });
    await expect(drawer.getByRole('radio', { name: 'Cash' })).toBeVisible();
    await expect(drawer.getByRole('radio', { name: 'Accrual' })).toBeVisible();

    // Click the radio directly (some environments inject the TanStack Query
    // Devtools overlay which intercepts pointer events; element.click()
    // bypasses it and still fires the React change event that updates the
    // form).
    await drawer
      .getByRole('radio', { name: 'Cash' })
      .evaluate((el) => (el as HTMLInputElement).click());

    // Submit the form directly for the same reason as the radio above.
    await drawer
      .getByRole('button', { name: 'Calculate report' })
      .evaluate((el) => (el as HTMLButtonElement).click());

    await expect(page).toHaveURL(/basis=cash/);
    await expect(
      page.getByTestId('financial-sheet-accounting-basis'),
    ).toContainText('Cash', { timeout: 30_000 });
  });

  test('should render the Cash Flow Statement report.', async ({ page }) => {
    await page.goto('/financial-reports/cash-flow');
    await waitForReportPage(page, 'Cash Flow Statement');
    await waitForReportRows(page, 'cash-flow');
  });

  test('should render the Receivable Aging Summary report.', async ({
    page,
  }) => {
    await page.goto('/financial-reports/receivable-aging-summary');
    await waitForReportPage(page, 'Receivable Aging Summary');
    await waitForReportRows(page, 'ar-aging');
  });

  test('should render the Payable Aging Summary report.', async ({ page }) => {
    await page.goto('/financial-reports/payable-aging-summary');
    await waitForReportPage(page, 'Payable Aging Summary');
    await waitForReportRows(page, 'ap-aging');
  });

  test('should render the Customers Balance Summary report.', async ({
    page,
  }) => {
    await page.goto('/financial-reports/customers-balance-summary');
    await waitForReportPage(page, 'Customers Balance Summary');
    await waitForReportRows(page, 'customers-balance');
  });

  test('should render the Vendors Balance Summary report.', async ({
    page,
  }) => {
    await page.goto('/financial-reports/vendors-balance-summary');
    await waitForReportPage(page, 'Vendors Balance Summary');
    await waitForReportRows(page, 'vendors-balance');
  });

  test('should render the Customers Transactions report.', async ({ page }) => {
    await page.goto('/financial-reports/transactions-by-customers');
    await waitForReportPage(page, 'Customers Transactions');
    await waitForReportRows(page, 'customers-transactions');
  });

  test('should render the Vendors Transactions report.', async ({ page }) => {
    await page.goto('/financial-reports/transactions-by-vendors');
    await waitForReportPage(page, 'Vendors Transactions');
    await waitForReportRows(page, 'vendors-transactions');
  });

  test('should render the Sales by items report.', async ({ page }) => {
    await page.goto('/financial-reports/sales-by-items');
    await waitForReportPage(page, 'Sales by items');
    await waitForReportRows(page, 'sales-by-items');
  });

  test('should render the Purchases by items report.', async ({ page }) => {
    await page.goto('/financial-reports/purchases-by-items');
    await waitForReportPage(page, 'Purchases by items');
    await waitForReportRows(page, 'purchases-by-items');
  });

  test('should render the Inventory valuation report.', async ({ page }) => {
    await page.goto('/financial-reports/inventory-valuation');
    await waitForReportPage(page, 'Inventory valuation');
    await waitForReportRows(page, 'inventory-valuation');
  });

  test('should render the Inventory Item Details report.', async ({ page }) => {
    await page.goto('/financial-reports/inventory-item-details');
    await waitForReportPage(page, 'Inventory Item Details');
    await waitForReportRows(page, 'inventory-item-details');
  });

  test('should render the Sales Tax Liability Summary report.', async ({
    page,
  }) => {
    // The seeded invoice is not paid, so tax is only recognised on the
    // accrual basis.
    await page.goto(
      '/financial-reports/sales-tax-liability-summary?basis=accrual',
    );
    await waitForReportPage(page, 'Sales Tax Liability Summary');
    await waitForReportRows(page, 'sales-tax-liability');
  });

  test('should render the Realized Gain or Loss report page.', async ({
    page,
  }) => {
    await page.goto('/financial-reports/realized-gain-loss');
    await waitForReportPage(page, 'Realized Gain or Loss');
    await expect(
      page.getByRole('button', { name: 'Customize Report' }),
    ).toBeVisible();
  });

  test('should render the Unrealized Gain or Loss report page.', async ({
    page,
  }) => {
    await page.goto('/financial-reports/unrealized-gain-loss');
    await waitForReportPage(page, 'Unrealized Gain or Loss');
    await expect(
      page.getByRole('button', { name: 'Customize Report' }),
    ).toBeVisible();
  });

  test('should render the Audit Log report.', async ({ page }) => {
    await enableEnterpriseForTests();
    // Only transactions created after activation produce audit entries on a fresh server.
    await createExpenseViaApi(API_BASE, readApiAuth(), {
      referenceNo: `AUDIT-${EXPENSE_REFERENCE}`,
      amount: 100,
    });
    await page.goto('/financial-reports/audit-log');
    await waitForReportPage(page, 'Audit Log');
    await expect(page.getByTestId('audit-log-row').first()).toBeVisible({
      timeout: 30_000,
    });

    await page.getByRole('button', { name: 'Filter', exact: true }).click();
    const action = page.locator('.bp6-form-group').filter({
      has: page.getByText('Action', { exact: true }),
    });
    await action.getByPlaceholder('All').click();
    const option = page
      .getByRole('menuitem')
      .filter({ hasNotText: 'No results' })
      .first();
    const label = (await option.innerText()).trim();
    await option.click();
    const tag = action.locator('.bp6-tag');
    await expect(tag).toHaveText(label);
    await tag.getByRole('button').click();
    await expect(tag).toHaveCount(0);
  });
});
