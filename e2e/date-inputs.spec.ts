import { test, expect, type Locator, type Page } from '@playwright/test';
import { faker } from '@faker-js/faker';
import {
  createCustomerViaApi,
  createDeliveredInvoiceViaApi,
  createItemViaApi,
  findItemIdByName,
  readApiAuth,
} from './_api';
import {
  selectCustomer,
  selectEntryItem,
  waitForInvoiceForm,
  waitForInvoicesList,
} from './_invoices';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

// Unique name so the invoice form's item picker resolves a single item.
const ITEM_NAME = `E2E Date Item ${faker.string.alphanumeric(6)}`;

// West of UTC, where UTC midnight is still the previous day. Date inputs
// showed stored dates a day early here and saved picked days a day late.
test.use({ timezoneId: 'America/Los_Angeles' });

/**
 * Seeds a fresh customer through the API and returns it.
 */
async function seedCustomer() {
  const auth = readApiAuth();
  const displayName = `E2E Date Customer ${faker.string.alphanumeric(6)}`;
  const customer = await createCustomerViaApi(API_BASE, auth, {
    displayName,
  });
  return { id: customer.id as number, displayName };
}

/**
 * Read the displayed calendar month and year alongside the day button.
 */
async function calendarDate(page: Page, day: Locator): Promise<string> {
  const calendar = page.locator('.bp6-datepicker');
  const month = Number(await calendar.locator('select[name="months"]').inputValue()) + 1;
  const year = await calendar.locator('select[name="years"]').inputValue();
  return [year, String(month).padStart(2, '0'), (await day.innerText()).padStart(2, '0')].join('-');
}

/**
 * Returns the input of the invoice date field.
 */
function invoiceDateInput(page: Page): Locator {
  return page
    .locator('.bp6-form-group')
    .filter({ hasText: 'Invoice Date' })
    .locator('input');
}

/**
 * Opens the calendar of the given date input and returns the day it has
 * selected, as `YYYY-MM-DD`. Reading the calendar rather than the input text
 * keeps the check independent of the organization's date format.
 */
async function openCalendarSelectedDay(page: Page, input: Locator) {
  await input.click();

  const selected = page.locator('.rdp-day_selected');
  await expect(selected).toBeVisible({ timeout: 10_000 });

  return calendarDate(page, selected);
}

test.describe('date inputs', () => {
  test.beforeAll(async () => {
    const auth = readApiAuth();

    // Seeds the item that the invoice forms select.
    await createItemViaApi(API_BASE, auth, {
      name: ITEM_NAME,
      type: 'service',
    });
  });

  test('should show today by default and save the day picked in the calendar.', async ({
    page,
  }) => {
    const customer = await seedCustomer();

    await page.goto('/invoices/new');
    await waitForInvoiceForm(page, 'New Invoice');
    await selectCustomer(page, customer.displayName);
    await selectEntryItem(page, ITEM_NAME);

    // Computed in the browser on purpose: this spec pins the browser to
    // America/Los_Angeles while the test runner keeps the machine time zone,
    // so a Node-side helper would compare against the wrong "today".
    const today = await page.evaluate(() => {
      const now = new Date();
      const pad = (value: number) => String(value).padStart(2, '0');
      return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    });
    expect
      .soft(await openCalendarSelectedDay(page, invoiceDateInput(page)))
      .toBe(today);

    // Picks another day of the month shown in the calendar.
    const day = page
      .locator(
        '.rdp-day:not(.rdp-day_outside):not(.rdp-day_selected):not(:disabled)',
      )
      .first();
    const pickedDate = await calendarDate(page, day);
    await day.click();

    const createRequest = page.waitForRequest(
      (request) =>
        new URL(request.url()).pathname === '/api/sale-invoices' &&
        request.method() === 'POST',
      { timeout: 20_000 },
    );
    await page.getByRole('button', { name: 'Save as Draft' }).click();

    const body = (await createRequest).postDataJSON();
    expect(body.invoice_date ?? body.invoiceDate).toBe(pickedDate);

    await waitForInvoicesList(page);
  });

  test('should show the stored date on the edit form.', async ({ page }) => {
    const auth = readApiAuth();
    const customer = await seedCustomer();
    const itemId = await findItemIdByName(API_BASE, auth, ITEM_NAME);

    const invoice = await createDeliveredInvoiceViaApi(API_BASE, auth, {
      customerId: customer.id,
      itemId,
      rate: 100,
      date: '2026-08-31',
    });

    const invoiceResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/sale-invoices/${invoice.id}` &&
        response.request().method() === 'GET',
      { timeout: 30_000 },
    );
    await page.goto(`/invoices/${invoice.id}/edit`);
    await waitForInvoiceForm(page, 'Edit Invoice');

    const served = await (await invoiceResponse).json();
    const servedDate: string = served.invoice_date ?? served.invoiceDate;

    // `DATE` columns are served as calendar dates, not UTC instants.
    expect(servedDate).toBe('2026-08-31');

    expect(await openCalendarSelectedDay(page, invoiceDateInput(page))).toBe(
      '2026-08-31',
    );
  });

  test('should show dates far in the past or future on the edit form.', async ({
    page,
  }) => {
    const auth = readApiAuth();
    const customer = await seedCustomer();
    const itemId = await findItemIdByName(API_BASE, auth, ITEM_NAME);
    const year = new Date().getFullYear();

    // Blueprint's default range only reaches 20 years back and 6 months
    // ahead, which showed these dates as "Out of range".
    for (const date of [`${year - 25}-03-15`, `${year + 2}-03-15`]) {
      const invoice = await createDeliveredInvoiceViaApi(API_BASE, auth, {
        customerId: customer.id,
        itemId,
        rate: 100,
        date,
      });
      await page.goto(`/invoices/${invoice.id}/edit`);
      await waitForInvoiceForm(page, 'Edit Invoice');

      await expect(invoiceDateInput(page)).not.toHaveValue('Out of range');
      expect(await openCalendarSelectedDay(page, invoiceDateInput(page))).toBe(
        date,
      );
      await page.keyboard.press('Escape');
    }
  });
});
