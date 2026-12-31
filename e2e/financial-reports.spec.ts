import { test, expect, type Locator, type Page } from '@playwright/test';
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
  waitForCostCompute,
} from './_api';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

// Unique names so reseeding within a run never collides with existing rows.
const CUSTOMER_NAME = `E2E Customer ${faker.string.alphanumeric(6)}`;
const VENDOR_NAME = `E2E Vendor ${faker.string.alphanumeric(6)}`;
const ITEM_NAME = `E2E Item ${faker.string.alphanumeric(6)}`;
const TAX_RATE_NAME = `E2E VAT ${faker.string.alphanumeric(4)}`;
const TAX_RATE_CODE = `VAT-${faker.string.alphanumeric(4)}`;
const EXPENSE_REFERENCE = `RPT-${faker.string.alphanumeric(6).toUpperCase()}`;
// A numeric-looking bill number must not receive negative amount styling.
const BILL_NUMBER = `-${Date.now()}`;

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

/** Drags a report header and checks that its data cells follow the new width. */
async function expectColumnResize(page: Page, title: Locator, cell: Locator) {
  const header = page.locator('.bp6-table-column-header-cell').filter({
    has: title,
  });
  const handle = header.locator('.bp6-table-resize-vertical');
  await handle.hover();
  const width = (await cell.boundingBox())!.width;
  const box = (await handle.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  await expect
    .poll(async () => (await cell.boundingBox())?.width)
    .toBeGreaterThan(width);
  expect((await header.boundingBox())!.width).toBe(
    (await cell.boundingBox())!.width,
  );
}

test.describe('financial reports', () => {
  let customerId: number;
  let vendorId: number;
  let itemId: number;
  let taxRateId: number;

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
    // valuation, summary and item details reports (they only count inventory transactions).
    const itemResult = await createItemViaApi(API_BASE, auth, {
      name: ITEM_NAME,
      type: 'inventory',
    });
    itemId =
      itemResult?.id ?? (await findItemIdByName(API_BASE, auth, ITEM_NAME));
    const taxRate = await createTaxRateViaApi(API_BASE, auth, {
      name: TAX_RATE_NAME,
      code: TAX_RATE_CODE,
      rate: 10,
    });
    taxRateId = taxRate.id;

    customerId =
      customerResult?.id ??
      (await findCustomerIdByName(API_BASE, auth, CUSTOMER_NAME));
    vendorId =
      vendorResult?.id ??
      (await findVendorIdByName(API_BASE, auth, VENDOR_NAME));

    // Purchase first so the inventory IN lot precedes the sale OUT lot.
    await createOpenedBillViaApi(API_BASE, auth, {
      vendorId,
      billNumber: BILL_NUMBER,
      itemId,
      rate: 40,
      quantity: 5,
    });
    await createDeliveredInvoiceViaApi(API_BASE, auth, {
      customerId,
      itemId,
      rate: 100,
      quantity: 2,
      taxRateId,
    });
  });

  test('should render the Trial Balance Sheet report.', async ({ page }) => {
    await page.goto('/financial-reports/trial-balance-sheet');
    await waitForReportPage(page, 'Trial Balance Sheet');
    await waitForReportRows(page, 'trial-balance');

    const debit = page.getByTitle('Debit', { exact: true });
    await expectColumnResize(
      page,
      debit,
      page.getByTestId(/^trial-balance-cell--.*--debit$/).first(),
    );
    await debit.hover();
    await debit.locator('[data-icon="chevron-down"]').click();
    const sortedReport = page.waitForResponse((response) => {
      const { pathname, searchParams } = new URL(response.url());
      return (
        pathname.endsWith('/reports/trial-balance-sheet') &&
        searchParams.get('column_sort_by') === 'debit' &&
        searchParams.get('sort_order') === 'desc'
      );
    });
    await page.getByRole('menuitem', { name: 'Sort Desc' }).click();
    expect((await sortedReport).ok()).toBe(true);
    await expect(page).toHaveURL(/columnSortBy=debit/);
    await expect(page).toHaveURL(/sortOrder=desc/);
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

  test('should render the General Ledger report.', async ({ page }) => {
    await page.goto('/financial-reports/general-ledger');
    await waitForReportPage(page, 'General Ledger');
    await waitForReportRows(page, 'general-ledger');

    const account = page.getByTestId('general-ledger-row--ACCOUNT').first();
    await expectColumnResize(page, page.getByTitle(/^Date$/i), account);
    const toggle = account.getByRole('button');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    // The closing balance can be outside the virtualized window on busy accounts.
    await expect(
      page
        .getByTestId(/^general-ledger-row--(OPENING|CLOSING)_BALANCE/)
        .first(),
    ).toBeVisible();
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

  for (const [path, prefix, total] of [
    ['balance-sheet', 'balance-sheet', 'ASSETS'],
    ['profit-loss-sheet', 'profit-loss', 'NET_INCOME'],
  ]) {
    test(`should keep quarterly comparisons distinct in ${path}.`, async ({
      page,
    }) => {
      await page.goto(
        `/financial-reports/${path}?displayColumnsType=quarter&previousYear=true`,
      );
      await waitForReportRows(page, prefix);
      await expect(
        page.getByTitle('Account name', { exact: true }),
      ).toHaveCount(1);

      // Each quarter reuses the same total and previous-year keys.
      for (const index of [1, 2, 3, 4]) {
        await expect(
          page.getByTestId(`${prefix}-cell--TOTAL--${total}--period-${index}`),
        ).toBeVisible();
      }
    });
  }

  test('should render the Journal Sheet report.', async ({ page }) => {
    await page.goto('/financial-reports/journal-sheet');
    await waitForReportPage(page, 'Journal Sheet');
    await waitForReportRows(page, 'journal');
    await expectColumnResize(
      page,
      page.getByTitle(/^Date$/i),
      page.getByTestId(/^journal-row--/).first(),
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

    const operating = page.getByTestId('cash-flow-row--AGGREGATE--OPERATING');
    const netIncome = page.getByTestId('cash-flow-row--NET_INCOME--NET_INCOME');
    const closingCash = page.getByTestId(
      'cash-flow-cell--TOTAL--CASH_END_PERIOD--total',
    );
    await expect(closingCash).toHaveText(/\d/);
    await expect(netIncome).toBeVisible();
    await operating.getByTestId('expand-toggle').click();
    await expect(netIncome).toHaveCount(0);
    await operating.getByTestId('expand-toggle').click();
    await expect(netIncome).toBeVisible();

    // Period columns precede the overall total in the Cash Flow response.
    const total = await closingCash.innerText();
    await page.goto('/financial-reports/cash-flow?displayColumnsType=month');
    await expect(
      page.getByTestId('cash-flow-cell--TOTAL--CASH_END_PERIOD--period-1'),
    ).toBeVisible();
    await expect(closingCash).toHaveText(total);
  });

  for (const [title, path, prefix] of [
    ['Receivable Aging Summary', 'receivable-aging-summary', 'ar-aging'],
    ['Payable Aging Summary', 'payable-aging-summary', 'ap-aging'],
  ]) {
    test(`should render the ${title} report.`, async ({ page }) => {
      await page.goto(`/financial-reports/${path}`);
      await waitForReportPage(page, title);
      await waitForReportRows(page, prefix);
      const total = page.getByTestId(`${prefix}-cell--total--total`);
      await expect(total).toHaveText(/\d/);
      const balance = await total.innerText();

      await page.goto(
        `/financial-reports/${path}?agingPeriods=5&agingDaysBefore=15`,
      );
      await expect(page.getByTitle('16 - 30', { exact: true })).toBeVisible();
      await expect(
        page.getByTestId(`${prefix}-cell--total--aging_period-6`),
      ).toBeVisible();
      await expect(total).toHaveText(balance);

      // Sorting contacts must leave the combined balance below them.
      const header = page.getByTitle('Total', { exact: true });
      await header.hover();
      await header.locator('[data-icon="chevron-down"]').click();
      await page.getByRole('menuitem', { name: 'Sort Desc' }).click();
      await expect(
        page.getByTestId(new RegExp(`^${prefix}-row--`)).last(),
      ).toHaveAttribute('data-testid', `${prefix}-row--total`);
    });
  }

  for (const { contact, name, amount } of [
    { contact: 'Customer', name: CUSTOMER_NAME, amount: '220.00' },
    { contact: 'Vendor', name: VENDOR_NAME, amount: '200.00' },
  ]) {
    const title = `${contact}s Balance Summary`;
    const prefix = `${contact.toLowerCase()}s-balance`;
    const type = contact.toUpperCase();

    test(`should render the ${title} report.`, async ({ page }) => {
      const id = contact === 'Customer' ? customerId : vendorId;
      await page.goto(
        `/financial-reports/${prefix}-summary?${contact.toLowerCase()}sIds[0]=${id}`,
      );
      await waitForReportPage(page, title);
      await waitForReportRows(page, prefix);

      const balance = `${prefix}-cell--${type}--0`;
      const total = `${prefix}-cell--TOTAL`;
      const percentage = page.getByTestId(`${balance}--percentage_of_column`);
      await expect(page.getByTestId(`${prefix}-row--${type}`)).toHaveText(name);
      await expect(page.getByTestId(`${balance}--total`)).toContainText(amount);
      await expect(page.getByTestId(`${total}--total`)).toContainText(amount);
      await expect(percentage).toHaveCount(0);

      await page.getByRole('button', { name: 'Customize Report' }).click();
      const drawer = page.getByTestId('financial-report-drawer');
      await drawer.getByText('% of column', { exact: true }).click();
      await drawer.getByRole('button', { name: 'Calculate report' }).click();
      await expect(percentage).toHaveText('%100.00');
      await expect(
        page.getByTestId(`${total}--percentage_of_column`),
      ).toHaveText('%100.00');
      await expect(page.getByTestId(`${total}--total`)).toContainText(amount);

      // The total stays below the selected contact in descending name order.
      const header = page.getByTitle(`${contact} Name`, { exact: true });
      await header.hover();
      await header.locator('[data-icon="chevron-down"]').click();
      await page.getByRole('menuitem', { name: 'Sort Desc' }).click();
      await expect(
        page.getByTestId(new RegExp(`^${prefix}-row--`)).last(),
      ).toHaveAttribute('data-testid', `${prefix}-row--TOTAL`);
    });
  }

  for (const report of [
    {
      title: 'Customers Transactions',
      contact: 'customer',
      name: CUSTOMER_NAME,
      account: 'Accounts Receivable',
      reference: /\S/,
      column: 'debit',
      amount: '220.00',
    },
    {
      title: 'Vendors Transactions',
      contact: 'vendor',
      name: VENDOR_NAME,
      account: 'Accounts Payable',
      reference: BILL_NUMBER,
      column: 'credit',
      amount: '200.00',
    },
  ]) {
    const { title, contact, name, account, column, amount } = report;
    const prefix = `${contact}s-transactions`;
    const type = contact.toUpperCase();

    test(`should render the ${title} report.`, async ({ page }) => {
      const id = contact === 'customer' ? customerId : vendorId;
      await page.goto(
        `/financial-reports/transactions-by-${contact}s?${contact}sIds[0]=${id}&numberFormat[showInRed]=true`,
      );
      await waitForReportPage(page, title);
      await waitForReportRows(page, prefix);

      /** Finds a column in the selected contact's transaction or balance row. */
      const cell = (row: string, key: string) =>
        page.getByTestId(new RegExp(`^${prefix}-cell--${row}--.+--${key}$`));

      const contactRow = page.getByTestId(`${prefix}-row--${type}`);
      const toggle = contactRow.getByRole('button', { name });
      const summary = cell(type, 'running_balance').locator('.cell-inner');
      const entries = page.getByTestId(new RegExp(`^${prefix}-row--`));
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(summary).toBeHidden();
      await expect(cell('TRANSACTION', 'account_name')).toContainText(account);
      const reference = cell('TRANSACTION', 'transaction_type');
      await expect(reference).toHaveText(report.reference);
      await expect(reference).not.toHaveClass(/is-negative-amount/);
      await expect(cell('TRANSACTION', column)).toContainText(amount);
      await expect(cell('TRANSACTION', 'running_balance')).toContainText(
        amount,
      );
      await expect(cell('CLOSING_BALANCE', 'running_balance')).toContainText(
        amount,
      );

      // Sorting by balance must leave each transaction between its opening and closing rows.
      const header = page.getByTitle('Running Balance', { exact: true });
      await header.hover();
      await header.locator('[data-icon="chevron-down"]').click();
      await page.getByRole('menuitem', { name: 'Sort Desc' }).click();
      await expect(entries).toHaveText([
        name,
        'Opening balance',
        /\d/,
        'Closing balance',
      ]);

      await toggle.click();
      await expect(entries).toHaveCount(1);
      await expect(summary).toBeVisible();
      await expect(summary).toContainText(amount);

      await page.getByRole('button', { name: 'All Transactions' }).click();
      await expect(entries).toHaveCount(4);
      await expect(summary).toBeHidden();
    });
  }

  for (const report of [
    {
      title: 'Sales by items',
      path: 'sales-by-items',
      quantity: 'sold_quantity',
      amount: 'sold_amount',
      average: 'average_price',
      units: '2.00',
      rate: '100.00',
      value: '200.00',
    },
    {
      title: 'Purchases by items',
      path: 'purchases-by-items',
      quantity: 'quantity_purchases',
      amount: 'purchase_amount',
      average: 'average_cost',
      units: '5.00',
      rate: '40.00',
      value: '200.00',
    },
    {
      title: 'Inventory valuation',
      path: 'inventory-valuation',
      quantity: 'quantity',
      amount: 'valuation',
      average: 'average',
      units: '3.00',
      rate: '40.00',
      value: '120.00',
    },
  ]) {
    const { title, path, quantity, amount, average, units, rate, value } =
      report;

    test(`should render the ${title} report.`, async ({ page }) => {
      if (path === 'inventory-valuation') {
        test.setTimeout(180_000);
        await waitForCostCompute(API_BASE, readApiAuth());
      }
      await page.goto(`/financial-reports/${path}?itemsIds=${itemId}`);
      await waitForReportPage(page, title);
      await waitForReportRows(page, path);

      const itemName = page.getByTestId(`${path}-row--ITEM`);
      await expect(itemName).toHaveText(ITEM_NAME);
      const item = `${path}-cell--ITEM--0`;
      const total = `${path}-cell--TOTAL`;
      await expect(page.getByTestId(`${item}--${quantity}`)).toHaveText(units);
      await expect(page.getByTestId(`${item}--${amount}`)).toContainText(value);
      await expect(page.getByTestId(`${item}--${average}`)).toContainText(rate);
      await expect(page.getByTestId(`${total}--${quantity}`)).toHaveText(units);
      await expect(page.getByTestId(`${total}--${amount}`)).toContainText(
        value,
      );
      await expect(page.getByTestId(`${total}--${average}`)).toBeEmpty();

      // Resizing the frozen name header must also resize the item cells.
      const header = page.getByTitle(/^Item name$/i);
      await expectColumnResize(page, header, itemName);

      // Sorting the blank name of the total must not move it above the item.
      await header.hover();
      await header.locator('[data-icon="chevron-down"]').click();
      await page.getByRole('menuitem', { name: 'Sort Asc' }).click();
      await expect(
        page.getByTestId(new RegExp(`^${path}-row--`)).last(),
      ).toHaveAttribute('data-testid', `${path}-row--TOTAL`);
    });
  }

  test('should render the Inventory summary report.', async ({ page }) => {
    const prefix = 'inventory-summary';
    const path = `/financial-reports/${prefix}?itemsIds=${itemId}`;
    await page.goto(path);
    await waitForReportPage(page, 'Inventory summary');
    await waitForReportRows(page, prefix);

    const item = `${prefix}-cell--ITEM--${itemId}`;
    const total = `${prefix}-cell--TOTAL`;
    await expect(page.getByTestId(`${prefix}-row--ITEM--${itemId}`)).toHaveText(
      ITEM_NAME,
    );
    await expect(page.getByTestId(`${item}--opening_stock`)).toBeEmpty();
    await expect(page.getByTestId(`${total}--opening_stock`)).toHaveText(
      '0.00',
    );
    for (const row of [item, total]) {
      await expect(page.getByTestId(`${row}--quantity_in`)).toHaveText('5.00');
      await expect(page.getByTestId(`${row}--quantity_out`)).toHaveText('2.00');
      await expect(page.getByTestId(`${row}--closing_stock`)).toHaveText(
        '3.00',
      );
    }

    const header = page.getByTitle('Item Name', { exact: true });
    await header.hover();
    await header.locator('[data-icon="chevron-down"]').click();
    await page.getByRole('menuitem', { name: 'Sort Asc' }).click();
    await expect(
      page.getByTestId(new RegExp(`^${prefix}-row--`)).last(),
    ).toHaveAttribute('data-testid', `${prefix}-row--TOTAL`);

    // The next day starts with the previous closing stock and no new movements.
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const nextDay = formatLocalDate(tomorrow);
    await page.goto(`${path}&fromDate=${nextDay}&toDate=${nextDay}`);
    await waitForReportRows(page, prefix);
    await expect(page.getByTestId(`${item}--opening_stock`)).toHaveText('3.00');
    await expect(page.getByTestId(`${item}--quantity_in`)).toBeEmpty();
    await expect(page.getByTestId(`${item}--quantity_out`)).toBeEmpty();
    await expect(page.getByTestId(`${item}--closing_stock`)).toHaveText('3.00');
  });

  test('should render the Inventory Item Details report.', async ({ page }) => {
    test.setTimeout(180_000);
    await waitForCostCompute(API_BASE, readApiAuth());
    await page.setViewportSize({ width: 1800, height: 900 });
    const prefix = 'inventory-item-details';
    await page.goto(`/financial-reports/${prefix}?itemsIds=${itemId}`);
    await waitForReportPage(page, 'Inventory Item Details');
    await waitForReportRows(page, prefix);

    /** Finds a column across the selected item's movements or closing balance. */
    const cells = (row: string, key: string) =>
      page.getByTestId(new RegExp(`^${prefix}-cell--${row}--.+--${key}$`));

    const item = page.getByTestId(`${prefix}-row--ITEM`);
    const toggle = item.getByRole('button', { name: ITEM_NAME });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(cells('TRANSACTION', 'transaction_type')).toHaveText([
      'Bill',
      'Sale invoice',
    ]);
    await expect(cells('TRANSACTION', 'quantity')).toHaveText([
      '5.00',
      '-2.00',
    ]);
    await expect(cells('TRANSACTION', 'running_quantity')).toHaveText([
      '5.00',
      '3.00',
    ]);
    await expect(cells('TRANSACTION', 'running_value')).toHaveText([
      '200.00',
      '120.00',
    ]);
    await expect(cells('CLOSING_ENTRY', 'transaction_type')).toHaveText(
      'Closing balance',
    );
    await expect(cells('CLOSING_ENTRY', 'quantity')).toHaveText('3.00');
    await expect(cells('CLOSING_ENTRY', 'value')).toHaveText('120.00');
    await expect(cells('CLOSING_ENTRY', 'running_value')).toBeEmpty();
    await expect(
      page.locator(`.${prefix} .bp6-table-cell-ghost`).first(),
    ).toBeVisible();

    await toggle.click();
    await expect(page.getByTestId(`${prefix}-row--TRANSACTION`)).toHaveCount(0);
    await expect(cells('CLOSING_ENTRY', 'value')).toHaveCount(0);
    await page.getByRole('button', { name: 'All items', exact: true }).click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(cells('CLOSING_ENTRY', 'value')).toHaveText('120.00');
  });

  test('should render the Sales Tax Liability Summary report.', async ({
    page,
  }) => {
    const prefix = 'sales-tax-liability';
    // The seeded invoice is not paid, so tax is only recognised on the
    // accrual basis.
    await page.goto(
      '/financial-reports/sales-tax-liability-summary?basis=accrual',
    );
    await waitForReportPage(page, 'Sales Tax Liability Summary');
    await waitForReportRows(page, prefix);

    const name = page.getByTestId(`${prefix}-row--TaxRate--${taxRateId}`);
    const rate = `${prefix}-cell--TaxRate--${taxRateId}`;
    await expect(name).toHaveText(`${TAX_RATE_NAME} (10%)`);
    await expect(page.getByTestId(`${rate}--taxPercentage`)).toHaveText(
      '%10.00',
    );
    await expect(page.getByTestId(`${rate}--taxableAmount`)).toHaveText(
      '200.00',
    );
    await expect(page.getByTestId(`${rate}--collectedTax`)).toHaveText('20.00');
    await expect(page.getByTestId(`${rate}--taxRate`)).toHaveText('20.00');
    await expect(
      page.getByTestId(`${prefix}-cell--Total--taxPercentage`),
    ).toBeEmpty();

    const header = page.getByTitle('Tax Name', { exact: true });
    await header.hover();
    await header.locator('[data-icon="chevron-down"]').click();
    await page.getByRole('menuitem', { name: 'Sort Desc' }).click();
    await expect(
      page.getByTestId(new RegExp(`^${prefix}-row--`)).last(),
    ).toHaveAttribute('data-testid', `${prefix}-row--Total`);

    await page.getByRole('button', { name: 'Customize Report' }).click();
    const drawer = page.getByTestId('financial-report-drawer');
    await expect(drawer.getByRole('radio', { name: 'Accrual' })).toBeChecked();
    await drawer.getByText('Cash', { exact: true }).click();
    await drawer.getByRole('button', { name: 'Calculate report' }).click();
    await expect(page).toHaveURL(/basis=cash/);
    await expect(name).toHaveCount(0);
  });

  test('should sort Sales Tax Liability amounts numerically with the total last.', async ({
    page,
  }) => {
    // The report sends formatted cells, including an empty string for a hidden zero.
    const amounts = [
      '(AED1,200.50)',
      '-100.00',
      '-20.00',
      '',
      '900.00',
      '1,200.00',
    ];
    await page.route(
      '**/api/reports/sales-tax-liability-summary*',
      async (route) => {
        const response = await route.fetch();
        const report = await response.json();
        const { columns, rows } = report.table;
        const amountIndex = columns.findIndex(
          (column: { key: string }) => column.key === 'taxableAmount',
        );
        const total = rows.at(-1);
        /** Gives each rate a distinct balance without changing the server's column layout. */
        const rate = (id: number) => {
          const cells = [...rows[0].cells];
          cells[amountIndex] = { ...cells[amountIndex], value: amounts[id] };
          return { ...rows[0], id, cells };
        };
        report.table.rows = [4, 1, 5, 3, 0, 2].map(rate).concat(total);
        await route.fulfill({ response, json: report });
      },
    );
    await page.goto(
      '/financial-reports/sales-tax-liability-summary?basis=accrual',
    );
    const header = page.getByTitle('Taxable Amount', { exact: true });
    const values = page.getByTestId(
      /^sales-tax-liability-cell--TaxRate--\d+--taxableAmount$/,
    );
    for (const order of ['Asc', 'Desc']) {
      await header.hover();
      await header.locator('[data-icon="chevron-down"]').click();
      const sort = page.getByRole('menuitem', { name: `Sort ${order}` });
      await sort.click();
      await expect(sort).toHaveCount(0);
      await expect(values).toHaveText(
        order === 'Asc' ? amounts : [...amounts].reverse(),
      );
      await expect(
        page.getByTestId(/^sales-tax-liability-row--/).last(),
      ).toHaveAttribute('data-testId', 'sales-tax-liability-row--Total');
    }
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

  test('should load the next Audit Log page and display missing IP addresses.', async ({
    page,
  }) => {
    await enableEnterpriseForTests();
    await page.setViewportSize({ width: 1280, height: 600 });
    const summary =
      'Updated the payment terms on an invoice with a long description';
    await page.route('**/api/audit-logs?*', async (route) => {
      const params = new URL(route.request().url()).searchParams;
      const current = Number(params.get('page'));
      const data = Array.from(
        { length: current === 1 ? 20 : 1 },
        (_, index) => ({
          id: (current - 1) * 20 + index + 1,
          created_at_formatted: '2026-01-01 10:00:00',
          user_name: 'Audit user',
          action: 'Updated',
          subject: 'Invoice',
          summary: current === 1 ? `Invoice ${index + 1}` : summary,
          ip: current === 1 ? '127.0.0.1' : null,
        }),
      );
      await route.fulfill({
        json: { data, pagination: { total: 21, page: current, page_size: 20 } },
      });
    });

    await page.goto('/financial-reports/audit-log');
    await page.getByTestId('audit-log-row').first().hover();
    await page.mouse.wheel(0, 1200);
    await expect(page.getByTitle(summary, { exact: true })).toBeVisible();
    await expect(
      page.locator('.table--finance').getByText('—', { exact: true }),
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
    await expectColumnResize(
      page,
      page.getByTitle(/^Time$/i),
      page.getByTestId('audit-log-row').first(),
    );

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
