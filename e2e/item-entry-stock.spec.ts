import { expect, test, type Locator } from '@playwright/test';
import {
  createItemViaApi,
  createQuickInventoryAdjustmentViaApi,
  findItemIdByName,
  readApiAuth,
} from './_api';
import { selectEntryItem } from './_invoices';

const apiBase = process.env.PLAYWRIGHT_TEST_API_URL || 'http://localhost:3000';
const inventoryItemName = `E2E stock inventory ${Date.now()}`;
const serviceItemName = `E2E stock service ${Date.now()}`;

/**
 * Checks that the icon is centered and returns the button bounds for spacing checks.
 */
async function expectCenteredIcon(button: Locator) {
  const icon = (await button.locator('svg').boundingBox())!;
  const box = (await button.boundingBox())!;
  expect(icon.x + icon.width / 2).toBeCloseTo(box.x + box.width / 2);
  expect(icon.y + icon.height / 2).toBeCloseTo(box.y + box.height / 2);
  return box;
}

// The stock tooltip formats quantities with the browser locale.
test.use({ locale: 'en-US' });

test.beforeAll(async () => {
  const auth = readApiAuth();
  const item = await createItemViaApi(apiBase, auth, {
    name: inventoryItemName,
    type: 'inventory',
    reorderPoint: 5,
  });
  await createQuickInventoryAdjustmentViaApi(apiBase, auth, {
    itemId:
      item?.id ?? (await findItemIdByName(apiBase, auth, inventoryItemName)),
    quantity: 1250,
  });
  await createItemViaApi(apiBase, auth, {
    name: serviceItemName,
    type: 'service',
  });
});

for (const form of ['invoices', 'bills']) {
  test(`shows the stock of inventory items on ${form} lines`, async ({
    page,
  }) => {
    await page.goto(`/${form}/new`);
    await selectEntryItem(page, inventoryItemName);

    // Add a service line; service items have no stock to show.
    const secondItemInput = page.getByPlaceholder('Enter an item...').nth(1);
    await secondItemInput.click();
    await secondItemInput.pressSequentially(serviceItemName);
    await page.getByRole('menuitem', { name: serviceItemName }).first().click();

    const quantities = page.getByRole('spinbutton');
    await expect(quantities.nth(1)).toHaveValue('1');
    await page.keyboard.press('Escape');

    const tooltip = page.getByTestId('item-stock-tooltip');
    const stockButton = page.getByRole('button', { name: 'Quantity on Hand' });
    await expect(stockButton).toHaveCount(1);
    await expectCenteredIcon(stockButton);

    await quantities.first().click();
    await expect(tooltip).toBeHidden();

    await stockButton.hover();
    const labels = tooltip.locator('dt');
    await expect(labels).toHaveText(['Quantity on Hand:', 'Reorder Point:']);
    await expect(labels.first()).toHaveCSS('font-weight', '400');
    await expect(labels.last()).toHaveCSS('font-weight', '400');
    await expect(tooltip.locator('dd')).toHaveText(['1,250', '5']);

    await quantities.first().hover();
    await expect(tooltip).toBeHidden();
  });
}

test('shows zero quantity on hand in red', async ({ page }) => {
  const itemName = `E2E zero stock ${Date.now()}`;
  await createItemViaApi(apiBase, readApiAuth(), {
    name: itemName,
    type: 'inventory',
  });

  await page.goto('/invoices/new');
  await selectEntryItem(page, itemName);
  await page.getByRole('button', { name: 'Quantity on Hand' }).hover();

  const quantity = page.getByTestId('item-stock-tooltip').locator('dd').first();
  await expect(quantity).toHaveText('0');
  await expect(quantity).toHaveCSS('color', 'rgb(255, 0, 0)');
});

test('centers the stock and batch icons and keeps the buttons 2px apart', async ({
  page,
}) => {
  await page.route('**/api/dashboard/boot', async (route) => {
    const response = await route.fetch();
    const boot = await response.json();
    await route.fulfill({
      response,
      json: {
        ...boot,
        features: boot.features.map((feature: { name: string }) =>
          feature.name === 'batch_tracking'
            ? { ...feature, is_accessible: true }
            : feature,
        ),
      },
    });
  });

  await page.goto('/invoices/new');
  await selectEntryItem(page, inventoryItemName);

  const batchButton = page.getByRole('button', {
    name: 'Select batches and allocate quantities',
  });
  const stockButton = page.getByRole('button', { name: 'Quantity on Hand' });
  const batchBox = await expectCenteredIcon(batchButton);
  const stockBox = await expectCenteredIcon(stockButton);
  expect(stockBox.x - (batchBox.x + batchBox.width)).toBeCloseTo(2);
  expect(stockBox.width).toBe(batchBox.width);
  expect(stockBox.height).toBe(batchBox.height);

  await stockButton.hover();
  await expect(page.getByTestId('item-stock-tooltip')).toBeVisible();
  await batchButton.click();
  await expect(page.getByTestId('item-stock-tooltip')).toBeHidden();
  await expect(
    page.getByText('Allocate batches', { exact: true }),
  ).toBeVisible();
});
