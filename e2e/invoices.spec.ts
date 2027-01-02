import { test, expect, type Page, type Request } from '@playwright/test';
import { faker } from '@faker-js/faker';
import { createCustomerViaApi, createItemViaApi, readApiAuth } from './_api';
import {
  createInvoice,
  deleteInvoiceViaRow,
  filterInvoicesByNumber,
  selectCustomer,
  selectEntryItem,
  waitForInvoiceForm,
  waitForInvoicesList,
} from './_invoices';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

// Unique name so the invoice form's item picker resolves a single item.
const ITEM_NAME = `E2E Inv Item ${faker.string.alphanumeric(6)}`;

/**
 * Generates a unique customer display name per test. The customer is seeded
 * through the API so the invoice form can select it.
 */
function generateCustomerName() {
  return `E2E Inv Customer ${faker.string.alphanumeric(6)}`;
}

/**
 * Seeds a fresh customer for one test and returns its display name.
 */
async function seedCustomer(email?: string) {
  const auth = readApiAuth();
  const displayName = generateCustomerName();
  await createCustomerViaApi(API_BASE, auth, { displayName, email });
  return displayName;
}

/** Loads real invoice email defaults but intercepts every outbound message. */
async function interceptInvoiceMail(page: Page, failFirst = false) {
  const attempts: Request[] = [];
  await page.route(
    '**/api/sale-invoices/*/mail',
    /** Record each submission and optionally reject the first attempt. */
    (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      attempts.push(request);
      const status = failFirst && attempts.length === 1 ? 500 : 200;
      return route.fulfill({ status, json: {} });
    },
  );
  return attempts;
}

/**
 * Opens the edit form of the given invoice row through the context menu.
 */
async function openEditInvoiceForm(page: Page, invoiceNumber: string) {
  const row = await filterInvoicesByNumber(page, invoiceNumber);
  await row.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Edit Invoice' }).click();
  await waitForInvoiceForm(page, 'Edit Invoice');
}

test.describe('invoices', () => {
  test.beforeAll(async () => {
    const auth = readApiAuth();

    // Seeds the item that the invoice forms select in the UI.
    await createItemViaApi(API_BASE, auth, {
      name: ITEM_NAME,
      type: 'service',
    });
  });

  test.beforeEach(async ({ page }) => {
    await page.goto('/invoices');
  });

  test('should show the invoices page.', async ({ page }) => {
    await waitForInvoicesList(page);

    await expect(
      page.getByRole('button', { name: 'New Invoice' }).first(),
    ).toBeVisible();
  });

  test('should validate the required fields of the new invoice form.', async ({
    page,
  }) => {
    await waitForInvoicesList(page);

    await page.getByRole('button', { name: 'New Invoice' }).first().click();
    await waitForInvoiceForm(page, 'New Invoice');

    await page.getByRole('button', { name: 'Save as Draft' }).click();

    await expect(
      page.getByText('Customer name is a required field'),
    ).toBeVisible({ timeout: 15_000 });
  });

  test('should create an invoice successfully.', async ({ page }) => {
    await waitForInvoicesList(page);

    const displayName = await seedCustomer();
    const invoiceNumber = await createInvoice(page, {
      customerName: displayName,
      itemName: ITEM_NAME,
    });

    const row = await filterInvoicesByNumber(page, invoiceNumber);
    const id = await row.getAttribute('data-invoice-id');
    await expect(
      page
        .locator(`[data-invoice-id="${id}"]`)
        .getByText(displayName, { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
  });

  test('should edit an invoice successfully.', async ({ page }) => {
    await waitForInvoicesList(page);

    const displayName = await seedCustomer();
    const invoiceNumber = await createInvoice(page, {
      customerName: displayName,
      itemName: ITEM_NAME,
    });
    const newReference = `REF-${faker.string.alphanumeric(8).toUpperCase()}`;

    await openEditInvoiceForm(page, invoiceNumber);
    await expect(page.getByTestId('invoice-customer-select')).toContainText(
      displayName,
      { timeout: 30_000 },
    );

    await page.getByTestId('invoice-reference-input').fill(newReference);
    await page.getByRole('button', { name: 'Save as Draft' }).click();

    await waitForInvoicesList(page);

    const editedRow = await filterInvoicesByNumber(page, invoiceNumber);
    const id = await editedRow.getAttribute('data-invoice-id');
    await expect(
      page
        .locator(`[data-invoice-id="${id}"]`)
        .getByText(newReference, { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
  });

  /** A rejected save must keep the entered data and allow choosing a different action. */
  test('Save & Deliver stays on the form after a rejected save', async ({
    page,
  }) => {
    const customer = await seedCustomer();
    await page.goto('/invoices/new');
    await waitForInvoiceForm(page, 'New Invoice');
    await selectCustomer(page, customer);
    await selectEntryItem(page, ITEM_NAME);
    await page.route(
      '**/api/sale-invoices',
      /** Simulate a concurrent invoice using the same number. */
      (route) =>
        route.fulfill({
          status: 400,
          json: { errors: [{ type: 'INVOICE_NUMBER_NOT_UNIQUE' }] },
        }),
      { times: 1 },
    );

    await page.getByRole('button', { name: 'Save & Deliver' }).click();
    await expect(page.getByText('Sale invoice number is exists')).toBeVisible();
    await expect(page.getByTestId('invoice-customer-select')).toContainText(
      customer,
    );
    await expect(page).toHaveURL(/\/invoices\/new$/);
    await page.getByRole('button', { name: 'Save as Draft' }).click();
    await waitForInvoicesList(page);
    await expect(
      page.getByRole('heading', { name: 'Send Invoice Mail' }),
    ).toBeHidden();
  });

  /** A canceled email must leave a single saved draft on the invoice list. */
  test('Save & Deliver opens one mail drawer and keeps the new invoice as a draft on close', async ({
    page,
  }) => {
    const attempts = await interceptInvoiceMail(page);
    const customer = await seedCustomer();
    await page.goto('/invoices/new');
    await waitForInvoiceForm(page, 'New Invoice');
    await selectCustomer(page, customer);
    await selectEntryItem(page, ITEM_NAME);

    const [saved, defaults] = await Promise.all([
      page.waitForResponse('**/api/sale-invoices'),
      page.waitForResponse('**/api/sale-invoices/*/mail'),
      page.getByRole('button', { name: 'Save & Deliver' }).click(),
    ]);
    expect(saved.status()).toBe(201);
    expect(saved.request().postDataJSON().delivered).toBe(false);
    const { id, invoice_no } = await saved.json();
    expect(new URL(defaults.url()).pathname).toBe(
      `/api/sale-invoices/${id}/mail`,
    );
    await expect(page).toHaveURL(/\/invoices$/);
    const drawer = page.getByRole('heading', { name: 'Send Invoice Mail' });
    await expect(drawer).toBeVisible();
    await page.getByRole('button', { name: 'Send Mail', exact: true }).click();
    await expect(page.getByText('To address is required')).toBeVisible();
    await page.getByText('Close', { exact: true }).click();
    await expect(drawer).toBeHidden();
    await waitForInvoicesList(page);
    await filterInvoicesByNumber(page, invoice_no);
    await expect(
      page.locator(`[data-invoice-id="${id}"]`).getByText('Draft'),
    ).toBeVisible();
    expect(attempts).toHaveLength(0);
  });

  /** A draft edit must address the same invoice and allow retrying only the email. */
  test('Save & Deliver retries mail for an edited draft and refreshes after delivery', async ({
    page,
  }) => {
    const email = `invoice-${faker.string.alphanumeric(8)}@example.com`;
    const attempts = await interceptInvoiceMail(page, true);
    const customerName = await seedCustomer(email);
    const invoiceNumber = await createInvoice(page, {
      customerName,
      itemName: ITEM_NAME,
    });
    const drawer = page.getByRole('heading', { name: 'Send Invoice Mail' });
    await expect(drawer).toBeHidden();
    await openEditInvoiceForm(page, invoiceNumber);
    const id = new URL(page.url()).pathname.split('/')[2];
    await page
      .getByTestId('invoice-reference-input')
      .fill('Edited before mailing');
    const [saved] = await Promise.all([
      page.waitForResponse(`**/api/sale-invoices/${id}`),
      page.getByRole('button', { name: 'Save & Deliver' }).click(),
    ]);
    expect(saved.request().method()).toBe('PUT');
    expect(saved.request().postDataJSON().delivered).toBe(false);
    await expect(drawer).toBeVisible();
    await expect(page).toHaveURL(/\/invoices$/);
    const subject = page.locator('input[name="subject"]');
    await subject.fill('Your updated invoice');
    await page.getByText('Attach PDF', { exact: true }).click();

    const send = page.getByRole('button', { name: 'Send Mail', exact: true });
    await send.click();
    await expect(
      page.getByText('Couldn’t queue the invoice email. Please try again.'),
    ).toBeVisible();
    await expect(subject).toHaveValue('Your updated invoice');
    await send.click();
    await expect(
      page.getByText('Invoice email queued for delivery.'),
    ).toBeVisible();
    await expect(drawer).toBeHidden();
    await waitForInvoicesList(page);
    expect(attempts).toHaveLength(2);
    for (const attempt of attempts) {
      expect(new URL(attempt.url()).pathname).toBe(
        `/api/sale-invoices/${id}/mail`,
      );
      expect(attempt.postDataJSON()).toMatchObject({
        subject: 'Your updated invoice',
        to: [email],
        attach_invoice: false,
      });
    }

    // A second dashboard should refresh the customer's balance without a page reload.
    const customers = await page.context().newPage();
    await customers.goto('/customers');
    await customers
      .getByRole('button', { name: /filter|filters applied/i })
      .click();
    await customers.getByPlaceholder('Value').first().fill(customerName);
    const customerId = saved.request().postDataJSON().customer_id;
    const cells = customers.locator(`[data-customer-id="${customerId}"]`);
    await expect(cells.getByText('AED0.00', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await customers.keyboard.press('Escape');

    // Simulate the worker posting the draft after the queue has accepted the email.
    await filterInvoicesByNumber(page, invoiceNumber);
    const row = page.locator(`[data-invoice-id="${id}"]`);
    await expect(row.getByText('Draft')).toBeVisible();
    const auth = readApiAuth();
    const delivered = await page.request.put(
      `${API_BASE}/api/sale-invoices/${id}/deliver`,
      {
        headers: {
          authorization: `Bearer ${auth.accessToken}`,
          'organization-id': auth.organizationId,
        },
      },
    );
    expect(delivered.ok()).toBe(true);
    await expect(row.getByText(/Due in|Overdue by/)).toBeVisible();
    await expect(cells.getByText('AED100.00', { exact: true })).toBeVisible();
    await customers.close();

    await row
      .getByText(invoiceNumber, { exact: true })
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit Invoice' }).click();
    await waitForInvoiceForm(page, 'Edit Invoice');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await waitForInvoicesList(page);
    await expect(drawer).toBeHidden();
  });

  test('should delete an invoice successfully.', async ({ page }) => {
    await waitForInvoicesList(page);

    const displayName = await seedCustomer();
    const invoiceNumber = await createInvoice(page, {
      customerName: displayName,
      itemName: ITEM_NAME,
    });

    const row = await filterInvoicesByNumber(page, invoiceNumber);
    await deleteInvoiceViaRow(page, row);

    await expect(page.getByTestId('invoice-row')).toHaveCount(0, {
      timeout: 15_000,
    });
  });

  test('keeps bulk selection tied to invoice IDs across server pages and sorting', async ({
    page,
  }) => {
    const invoices = Array.from({ length: 21 }, (_, index) => ({
      id: 101 + index,
      invoice_no: `PAGE-${String(index + 1).padStart(2, '0')}`,
      due_date: '2025-08-01',
    }));
    await page.route(
      (url) => url.pathname === '/api/sale-invoices',
      (route) => {
        const query = new URL(route.request().url()).searchParams;
        const size = Number(query.get('page_size'));
        const start = (Number(query.get('page')) - 1) * size;
        const rows =
          query.get('column_sort_by') === 'invoice_no' &&
          query.get('sort_order') === 'desc'
            ? [...invoices].reverse()
            : invoices;
        return route.fulfill({
          json: {
            data: rows.slice(start, start + size),
            pagination: { total: invoices.length },
          },
        });
      },
    );
    await page.route('**/api/sale-invoices/validate-bulk-delete', (route) =>
      route.fulfill({ json: { deletable_count: 2, non_deletable_count: 0 } }),
    );
    await page.reload();

    const firstInvoice = page.getByTestId('invoice-row').first();
    const firstCheckbox = page.getByRole('checkbox', {
      name: 'Select row 1',
      exact: true,
    });
    await expect(firstInvoice).toHaveText('PAGE-01');
    await firstCheckbox.press('Space');
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(firstInvoice).toHaveText('PAGE-21');
    await expect(firstCheckbox).not.toBeChecked();
    await firstCheckbox.press('Space');

    const [validation] = await Promise.all([
      page.waitForRequest('**/api/sale-invoices/validate-bulk-delete'),
      page.getByRole('button', { name: 'Delete', exact: true }).click(),
    ]);
    expect(validation.postDataJSON().ids).toEqual([101, 121]);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    await page.getByRole('combobox', { name: 'Rows per page' }).click();
    await page.getByRole('option', { name: '30', exact: true }).click();
    await expect(firstInvoice).toHaveText('PAGE-01');
    await expect(firstCheckbox).toBeChecked();
    await expect(
      page.getByRole('button', { name: 'Next page' }),
    ).toBeDisabled();

    const invoiceNumberHeader = page.getByTitle('Invoice No', { exact: true });
    await invoiceNumberHeader.hover();
    await invoiceNumberHeader.locator('[data-icon="chevron-down"]').click();
    await page.getByRole('menuitem', { name: 'Sort Desc' }).click();
    await expect(firstInvoice).toHaveText('PAGE-21');
    await expect(firstCheckbox).toBeChecked();
  });
});

test.describe('invoice pagination', () => {
  for (const returnsTotal of [true, false]) {
    test(`can return to earlier invoices after deleting the last invoice on a page ${returnsTotal ? 'with' : 'without'} a total`, async ({
      page,
    }) => {
      const invoices = Array.from({ length: 21 }, (_, index) => ({
        id: index + 1,
        invoice_no: `INV-${index + 1}`,
        due_date: '2025-08-01',
      }));
      await page.route(
        (url) => url.pathname === '/api/sale-invoices',
        (route) => {
          const query = new URL(route.request().url()).searchParams;
          const size = Number(query.get('page_size'));
          const start = (Number(query.get('page')) - 1) * size;
          return route.fulfill({
            json: {
              data: invoices.slice(start, start + size),
              pagination: returnsTotal ? { total: invoices.length } : {},
            },
          });
        },
      );
      await page.route('**/api/sale-invoices/21', (route) => {
        expect(route.request().method()).toBe('DELETE');
        invoices.pop();
        return route.fulfill({ status: 204 });
      });
      await page.goto('/invoices');
      await waitForInvoicesList(page);

      const firstRow = page.getByTestId('invoice-row').first();
      await expect(firstRow).toHaveText('INV-1');
      await page.getByRole('button', { name: 'Next page' }).click();
      await expect(firstRow).toHaveText('INV-21');
      await deleteInvoiceViaRow(page, firstRow);
      if (!returnsTotal) {
        await expect(page.getByTestId('invoice-row')).toHaveCount(0);
        await page.getByRole('button', { name: 'Previous page' }).click();
      }
      await expect(firstRow).toHaveText('INV-1');
    });
  }
});
