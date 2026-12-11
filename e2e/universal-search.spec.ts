import { test, expect, type Page } from '@playwright/test';
import { faker } from '@faker-js/faker';
import {
  createItemViaApi,
  createOpenedBillViaApi,
  createVendorViaApi,
  findItemIdByName,
  findVendorIdByName,
  readApiAuth,
} from './_api';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

const VENDOR_NAME = `E2E QF Vendor ${faker.string.alphanumeric(6)}`;
const ITEM_NAME = `E2E QF Item ${faker.string.alphanumeric(6)}`;
const BILL_NUMBER = `QF-${faker.string.alphanumeric(8).toUpperCase()}`;

/**
 * Opens Quick find, picks the "Bills" resource type and selects the bill
 * whose number matches the keyword.
 */
async function openBillFromQuickFind(page: Page, billNumber: string) {
  await page.getByRole('button', { name: 'Quick find' }).click();

  const input = page.getByPlaceholder('Search...');
  await expect(input).toBeVisible();

  // The resource type defaults to the current page's type (e.g. Bills on the
  // bills list) or to Customers elsewhere; pick Bills explicitly.
  const typeButton = input.locator('xpath=..').getByRole('button');
  if ((await typeButton.textContent())?.trim() !== 'Bills') {
    await typeButton.click();
    await page.getByRole('menuitem', { name: 'Bills', exact: true }).click();
  }
  await input.fill(billNumber);

  const result = page
    .locator('.universal-search__item--bill')
    .filter({ hasText: billNumber });
  await expect(result).toBeVisible({ timeout: 15_000 });
  await result.click();
}

/**
 * Visible drawers showing the given bill.
 */
const billDrawers = (page: Page, billNumber: string) =>
  page
    .locator('.drawer-portal')
    .filter({ hasText: `Bill details (${billNumber})` });

test.describe('universal search (Quick find)', () => {
  test.beforeAll(async () => {
    const auth = readApiAuth();

    const vendor = await createVendorViaApi(API_BASE, auth, {
      displayName: VENDOR_NAME,
    });
    const item = await createItemViaApi(API_BASE, auth, {
      name: ITEM_NAME,
      type: 'service',
    });
    const vendorId =
      vendor?.id ?? (await findVendorIdByName(API_BASE, auth, VENDOR_NAME));
    const itemId =
      item?.id ?? (await findItemIdByName(API_BASE, auth, ITEM_NAME));

    await createOpenedBillViaApi(API_BASE, auth, {
      vendorId,
      itemId,
      rate: 120,
      billNumber: BILL_NUMBER,
    });
  });

  test('opens a bill from a page that does not mount the bill drawer', async ({
    page,
  }) => {
    await page.goto('/');
    await openBillFromQuickFind(page, BILL_NUMBER);

    await expect(billDrawers(page, BILL_NUMBER)).toHaveCount(1, {
      timeout: 15_000,
    });
  });

  test('opens exactly one bill drawer on the bills list page', async ({
    page,
  }) => {
    await page.goto('/bills');
    await expect(page.getByTestId('dashboard-topbar').locator('h1')).toHaveText(
      'Bills',
      { timeout: 30_000 },
    );
    await openBillFromQuickFind(page, BILL_NUMBER);

    await expect(billDrawers(page, BILL_NUMBER)).toHaveCount(1, {
      timeout: 15_000,
    });
  });
});
