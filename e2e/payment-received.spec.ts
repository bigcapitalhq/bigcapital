import { expect, test } from '@playwright/test';
import { faker } from '@faker-js/faker';
import {
  createCustomerViaApi,
  createDeliveredInvoiceViaApi,
  createItemViaApi,
  readApiAuth,
} from './_api';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

test('keeps open invoices when leaving Full Amount and updates them when switching customers', async ({
  page,
}) => {
  const auth = readApiAuth();
  const suffix = faker.string.alphanumeric(8);
  const displayName = `E2E Payment Customer ${suffix}`;
  const otherName = `E2E Other Customer ${suffix}`;
  const customer = await createCustomerViaApi(API_BASE, auth, { displayName });
  await createCustomerViaApi(API_BASE, auth, { displayName: otherName });
  const item = await createItemViaApi(API_BASE, auth, {
    name: `E2E Payment Item ${suffix}`,
    type: 'service',
  });
  const invoice = await createDeliveredInvoiceViaApi(API_BASE, auth, {
    customerId: customer.id,
    itemId: item.id,
    rate: 125.5,
  });

  const requestedCustomerIds: (string | null)[] = [];
  /** Records the customer filter sent with each receivable invoice request. */
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/sale-invoices/receivable') {
      requestedCustomerIds.push(url.searchParams.get('customer_id'));
    }
  });

  await page.goto('/payment-received/new');
  await page.getByRole('button', { name: /Select Customer Account/ }).click();
  expect(requestedCustomerIds).toEqual([]);
  await page.getByRole('menuitem', { name: displayName }).click();

  const invoiceRow = page.getByRole('row').filter({
    hasText: `#${invoice.invoice_no}`,
  });
  const payment = invoiceRow.getByRole('textbox');
  const amount = page.locator('input[name="amount"]');
  const receiveFull = page.getByRole('button', { name: /Receive full amount/ });
  await expect(invoiceRow).toBeVisible();
  expect(requestedCustomerIds).toContain(String(customer.id));
  await amount.focus();
  await amount.press('Tab');
  await expect(payment).toHaveValue('');
  await expect(receiveFull).toContainText('125.50');

  await amount.fill('100.75');
  await amount.press('Tab');
  await expect(payment).toHaveValue('100.75');

  await payment.fill('75.25');
  await amount.click();
  await amount.press('Tab');
  await expect(payment).toHaveValue('75.25');

  await receiveFull.click();
  await expect(amount).toHaveValue('125.5');
  await expect(payment).toHaveValue('125.5');

  await page.getByRole('button', { name: displayName }).click();
  await page.getByRole('menuitem', { name: otherName }).click();
  await expect(
    page.getByText(/There are no receivable invoices/),
  ).toBeVisible();
  await expect(invoiceRow).toHaveCount(0);
  await expect(receiveFull).toHaveCount(0);
  await expect(amount).toHaveValue('');

  await page.getByRole('button', { name: otherName }).click();
  await page.getByRole('menuitem', { name: displayName }).click();
  await expect(payment).toHaveValue('');
  await expect(receiveFull).toContainText('125.50');
});
