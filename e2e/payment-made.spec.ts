import { expect, test } from '@playwright/test';
import { faker } from '@faker-js/faker';
import {
  createVendorViaApi,
  createOpenedBillViaApi,
  createItemViaApi,
  readApiAuth,
} from './_api';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

test('keeps open bills when leaving Full Amount and updates them when switching vendors', async ({
  page,
}) => {
  const auth = readApiAuth();
  const suffix = faker.string.alphanumeric(8);
  const displayName = `E2E Payment Vendor ${suffix}`;
  const otherName = `E2E Other Vendor ${suffix}`;
  const vendor = await createVendorViaApi(API_BASE, auth, { displayName });
  await createVendorViaApi(API_BASE, auth, { displayName: otherName });
  const item = await createItemViaApi(API_BASE, auth, {
    name: `E2E Payment Item ${suffix}`,
    type: 'service',
  });
  const firstBill = `BILL-A-${suffix}`;
  const secondBill = `BILL-B-${suffix}`;
  await createOpenedBillViaApi(API_BASE, auth, {
    vendorId: vendor.id,
    itemId: item.id,
    billNumber: firstBill,
    date: '2025-05-12',
    rate: 75.5,
  });
  await createOpenedBillViaApi(API_BASE, auth, {
    vendorId: vendor.id,
    itemId: item.id,
    billNumber: secondBill,
    date: '2025-05-15',
    rate: 50,
  });

  const requestedVendorIds: (string | null)[] = [];
  /** Records the vendor filter sent with each payable bill request. */
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/bill-payments/new-page/entries') {
      requestedVendorIds.push(url.searchParams.get('vendor_id'));
    }
  });

  await page.goto('/payments-made/new');
  await page.getByRole('button', { name: /Select Vend[eo]r Account/ }).click();
  expect(requestedVendorIds).toEqual([]);
  await page.getByRole('menuitem', { name: displayName }).click();

  const firstRow = page.getByRole('row').filter({ hasText: firstBill });
  const secondRow = page.getByRole('row').filter({ hasText: secondBill });
  const firstPayment = firstRow.getByRole('textbox');
  const secondPayment = secondRow.getByRole('textbox');
  const amount = page.locator('input[name="amount"]');
  const payFull = page.getByRole('button', { name: /Receive full amount/ });
  await expect(firstRow).toContainText('2025 May 12');
  await expect(secondRow).toContainText('2025 May 15');
  expect(requestedVendorIds).toContain(String(vendor.id));

  await amount.focus();
  await amount.press('Tab');
  await expect(firstPayment).toHaveValue('');
  await expect(secondPayment).toHaveValue('');
  await expect(payFull).toContainText('125.50');

  await amount.fill('100.75');
  await amount.press('Tab');
  await expect(firstPayment).toHaveValue('75.5');
  await expect(secondPayment).toHaveValue('25.25');

  await firstPayment.fill('60.75');
  await secondPayment.fill('40');
  await amount.click();
  await amount.press('Tab');
  await expect(firstPayment).toHaveValue('60.75');
  await expect(secondPayment).toHaveValue('40');

  await payFull.click();
  await expect(amount).toHaveValue('125.5');
  await expect(firstPayment).toHaveValue('75.5');
  await expect(secondPayment).toHaveValue('50');

  await page.getByRole('button', { name: displayName }).click();
  await page.getByRole('menuitem', { name: otherName }).click();
  await expect(page.getByText(/There are no payable bills/)).toBeVisible();
  await expect(firstRow).toHaveCount(0);
  await expect(secondRow).toHaveCount(0);
  await expect(payFull).toHaveCount(0);
  await expect(amount).toHaveValue('');

  await page.getByRole('button', { name: otherName }).click();
  await page.getByRole('menuitem', { name: displayName }).click();
  await expect(firstPayment).toHaveValue('');
  await expect(secondPayment).toHaveValue('');
  await expect(payFull).toContainText('125.50');
});
