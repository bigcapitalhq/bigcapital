import { test, expect, type Page, type Request } from '@playwright/test';
import { faker } from '@faker-js/faker';
import { createCustomerViaApi, createItemViaApi, readApiAuth } from './_api';
import {
  createEstimate,
  deleteEstimateViaRow,
  filterEstimatesByNumber,
  selectCustomer,
  selectEntryItem,
  setEstimateExpirationDateBeforeEstimateDate,
  waitForEstimateForm,
  waitForEstimatesList,
} from './_estimates';

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';

// Unique name so the estimate form's item picker resolves a single item.
const ITEM_NAME = `E2E Est Item ${faker.string.alphanumeric(6)}`;

/**
 * Generates a unique customer display name per test. The customer is seeded
 * through the API so the estimate form can select it.
 */
function generateCustomerName() {
  return `E2E Est Customer ${faker.string.alphanumeric(6)}`;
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

/** Loads real estimate email defaults but intercepts every outbound message. */
async function interceptEstimateMail(page: Page, failFirst = false) {
  const attempts: Request[] = [];
  await page.route(
    '**/api/sale-estimates/*/mail',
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
 * Opens the edit form of the given estimate row through the context menu.
 */
async function openEditEstimateForm(page: Page, estimateNumber: string) {
  const row = await filterEstimatesByNumber(page, estimateNumber);
  await row.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Edit Estimate' }).click();
  await waitForEstimateForm(page, 'Edit Estimate');
}

test.describe('estimates', () => {
  test.beforeAll(async () => {
    const auth = readApiAuth();

    // Seeds the item that the estimate forms select in the UI.
    await createItemViaApi(API_BASE, auth, {
      name: ITEM_NAME,
      type: 'service',
    });
  });

  test.beforeEach(async ({ page }) => {
    await page.goto('/estimates');
  });

  test('should show the estimates page.', async ({ page }) => {
    await waitForEstimatesList(page);

    await expect(
      page.getByRole('button', { name: 'New Estimate' }).first(),
    ).toBeVisible();
  });

  test('should validate the required fields of the new estimate form.', async ({
    page,
  }) => {
    await waitForEstimatesList(page);

    await page.getByRole('button', { name: 'New Estimate' }).first().click();
    await waitForEstimateForm(page, 'New Estimate');

    await page.getByRole('button', { name: 'Save as Draft' }).click();

    await expect(
      page.getByText('Customer name is a required field'),
    ).toBeVisible({ timeout: 15_000 });
  });

  test('should validate the expiration date is later than the estimate date.', async ({
    page,
  }) => {
    await waitForEstimatesList(page);

    const displayName = await seedCustomer();

    await page.getByRole('button', { name: 'New Estimate' }).first().click();
    await waitForEstimateForm(page, 'New Estimate');

    await selectCustomer(page, displayName);
    await selectEntryItem(page, ITEM_NAME);
    await setEstimateExpirationDateBeforeEstimateDate(page);

    await page.getByRole('button', { name: 'Save as Draft' }).click();

    await expect(page.getByText(/field must be later than/)).toBeVisible({
      timeout: 15_000,
    });
  });

  test('should create an estimate successfully.', async ({ page }) => {
    await waitForEstimatesList(page);

    const displayName = await seedCustomer();
    const estimateNumber = await createEstimate(page, {
      customerName: displayName,
      itemName: ITEM_NAME,
    });

    const row = await filterEstimatesByNumber(page, estimateNumber);
    const id = await row.getAttribute('data-estimate-id');
    await expect(
      page
        .locator(`[data-estimate-id="${id}"]`)
        .getByText(displayName, { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
  });

  test('should edit an estimate successfully.', async ({ page }) => {
    await waitForEstimatesList(page);

    const displayName = await seedCustomer();
    const estimateNumber = await createEstimate(page, {
      customerName: displayName,
      itemName: ITEM_NAME,
    });
    const newReference = `REF-${faker.string.alphanumeric(8).toUpperCase()}`;

    await openEditEstimateForm(page, estimateNumber);
    await expect(page.getByTestId('estimate-customer-select')).toContainText(
      displayName,
      { timeout: 30_000 },
    );

    await page.getByTestId('estimate-reference-input').fill(newReference);
    await page.getByRole('button', { name: 'Save as Draft' }).click();

    await waitForEstimatesList(page);

    const editedRow = await filterEstimatesByNumber(page, estimateNumber);
    const id = await editedRow.getAttribute('data-estimate-id');
    await expect(
      page
        .locator(`[data-estimate-id="${id}"]`)
        .getByText(newReference, { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
  });

  /** A rejected save must keep the entered data and allow choosing a different action. */
  test('Save & Deliver stays on the form after a rejected save', async ({
    page,
  }) => {
    const customer = await seedCustomer();
    await page.goto('/estimates/new');
    await waitForEstimateForm(page, 'New Estimate');
    await selectCustomer(page, customer);
    await selectEntryItem(page, ITEM_NAME);
    await page.route(
      '**/api/sale-estimates',
      /** Simulate a concurrent estimate using the same number. */
      (route) =>
        route.fulfill({
          status: 400,
          json: { errors: [{ type: 'SALE_ESTIMATE_NUMBER_EXISTANCE' }] },
        }),
      { times: 1 },
    );

    await page.getByRole('button', { name: 'Save & Deliver' }).click();
    await expect(page.getByText('Estimate number is not unique')).toBeVisible();
    await expect(page.getByTestId('estimate-customer-select')).toContainText(
      customer,
    );
    await expect(page).toHaveURL(/\/estimates\/new$/);
    await page.getByRole('button', { name: 'Save as Draft' }).click();
    await waitForEstimatesList(page);
    await expect(
      page.getByRole('heading', { name: 'Send Estimate Mail' }),
    ).toBeHidden();
  });

  /** A canceled email must leave a single saved draft on the estimate list. */
  test('Save & Deliver opens one mail drawer and keeps the new estimate as a draft on close', async ({
    page,
  }) => {
    const attempts = await interceptEstimateMail(page);
    const customer = await seedCustomer();
    await page.goto('/estimates/new');
    await waitForEstimateForm(page, 'New Estimate');
    await selectCustomer(page, customer);
    await selectEntryItem(page, ITEM_NAME);

    const [saved, defaults] = await Promise.all([
      page.waitForResponse('**/api/sale-estimates'),
      page.waitForResponse('**/api/sale-estimates/*/mail'),
      page.getByRole('button', { name: 'Save & Deliver' }).click(),
    ]);
    expect(saved.status()).toBe(201);
    expect(saved.request().postDataJSON().delivered).toBe(false);
    const { id, estimate_number } = await saved.json();
    expect(new URL(defaults.url()).pathname).toBe(
      `/api/sale-estimates/${id}/mail`,
    );
    await expect(page).toHaveURL(/\/estimates$/);
    const drawer = page.getByRole('heading', { name: 'Send Estimate Mail' });
    await expect(drawer).toBeVisible();
    await page.getByRole('button', { name: 'Send Mail', exact: true }).click();
    await expect(page.getByText('To address is required')).toBeVisible();
    await page.getByText('Close', { exact: true }).click();
    await expect(drawer).toBeHidden();
    await waitForEstimatesList(page);
    await filterEstimatesByNumber(page, estimate_number);
    await expect(
      page.locator(`[data-estimate-id="${id}"]`).getByText('Draft'),
    ).toBeVisible();
    expect(attempts).toHaveLength(0);
  });

  /** A draft edit must address the same estimate and allow retrying only the email. */
  test('Save & Deliver retries mail for an edited draft and refreshes after delivery', async ({
    page,
  }) => {
    const email = `estimate-${faker.string.alphanumeric(8)}@example.com`;
    const attempts = await interceptEstimateMail(page, true);
    const customerName = await seedCustomer(email);
    const estimateNumber = await createEstimate(page, {
      customerName,
      itemName: ITEM_NAME,
    });
    const drawer = page.getByRole('heading', { name: 'Send Estimate Mail' });
    await expect(drawer).toBeHidden();
    await openEditEstimateForm(page, estimateNumber);
    const id = new URL(page.url()).pathname.split('/')[2];
    await page
      .getByTestId('estimate-reference-input')
      .fill('Edited before mailing');
    const [saved] = await Promise.all([
      page.waitForResponse(`**/api/sale-estimates/${id}`),
      page.getByRole('button', { name: 'Save & Deliver' }).click(),
    ]);
    expect(saved.request().method()).toBe('PUT');
    expect(saved.request().postDataJSON().delivered).toBe(false);
    await expect(drawer).toBeVisible();
    await expect(page).toHaveURL(/\/estimates$/);
    const subject = page.locator('input[name="subject"]');
    await subject.fill('Your updated estimate');
    await page.getByText('Attach PDF', { exact: true }).click();

    const send = page.getByRole('button', { name: 'Send Mail', exact: true });
    await send.click();
    await expect(
      page.getByText('Couldn’t queue the estimate email. Please try again.'),
    ).toBeVisible();
    await expect(subject).toHaveValue('Your updated estimate');
    await send.click();
    await expect(
      page.getByText('Estimate email queued for delivery.'),
    ).toBeVisible();
    await expect(drawer).toBeHidden();
    await waitForEstimatesList(page);
    expect(attempts).toHaveLength(2);
    for (const attempt of attempts) {
      expect(new URL(attempt.url()).pathname).toBe(
        `/api/sale-estimates/${id}/mail`,
      );
      expect(attempt.postDataJSON()).toMatchObject({
        subject: 'Your updated estimate',
        to: [email],
        attach_estimate: false,
      });
    }

    // Observe the customer's list while an estimate is delivered in another tab.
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

    // Exercise the same delivery operation the worker runs after the email succeeds.
    await filterEstimatesByNumber(page, estimateNumber);
    const row = page.locator(`[data-estimate-id="${id}"]`);
    await expect(row.getByText('Draft')).toBeVisible();
    const auth = readApiAuth();
    const refreshed = customers.waitForResponse(
      /** Match a refresh of this customer's filtered list. */
      (response) => {
        const url = new URL(response.url());
        return (
          url.pathname === '/api/customers' &&
          !!url.searchParams
            .get('stringified_filter_roles')
            ?.includes(customerName)
        );
      },
    );
    const delivered = await page.request.post(
      `${API_BASE}/api/sale-estimates/${id}/deliver`,
      {
        headers: {
          authorization: `Bearer ${auth.accessToken}`,
          'organization-id': auth.organizationId,
        },
      },
    );
    expect(delivered.ok()).toBe(true);
    await expect(row.getByText('Delivered', { exact: true })).toBeVisible();
    expect((await refreshed).ok()).toBe(true);
    await expect(cells.getByText('AED0.00', { exact: true })).toBeVisible();
    await customers.close();

    await row
      .getByText(estimateNumber, { exact: true })
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit Estimate' }).click();
    await waitForEstimateForm(page, 'Edit Estimate');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await waitForEstimatesList(page);
    await expect(drawer).toBeHidden();
  });

  test('should delete an estimate successfully.', async ({ page }) => {
    await waitForEstimatesList(page);

    const displayName = await seedCustomer();
    const estimateNumber = await createEstimate(page, {
      customerName: displayName,
      itemName: ITEM_NAME,
    });

    const row = await filterEstimatesByNumber(page, estimateNumber);
    await deleteEstimateViaRow(page, row);

    await expect(page.getByTestId('estimate-row')).toHaveCount(0, {
      timeout: 15_000,
    });
  });
});
