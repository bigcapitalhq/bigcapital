import { expect, test } from '@playwright/test';

const lists = [
  ['items', 'Item'],
  ['estimates', 'SaleEstimate'],
  ['invoices', 'SaleInvoice'],
  ['receipts', 'SaleReceipt'],
  ['credit-notes', 'CreditNote'],
] as const;

for (const [list, resource] of lists) {
  /** Check each toolbar menu before navigating to the list's preferences. */
  test(`${list} shows toolbar icons and opens preferences`, async ({
    page,
  }) => {
    await page.goto(`/${list}`);
    const toolbar = page.locator('.dashboard__actions-bar');
    const menu = page.locator('.bp6-popover').getByRole('menu');
    const options = menu.getByRole('menuitem');

    const views = toolbar.getByRole('button', { name: 'Table Views' });
    await views.click();
    await expect(options.first()).toBeVisible();
    await expect(options.locator('[data-icon]')).toHaveCount(0);
    await views.click();
    await expect(menu).toBeHidden();

    const rowHeight = toolbar.getByRole('button', { name: 'Rows height' });
    await rowHeight.click();
    await expect(options.locator('[data-icon="rows-three"]')).toBeVisible();
    await expect(options.locator('[data-icon="rows-two"]')).toBeVisible();
    await rowHeight.click();
    await expect(menu).toBeHidden();

    const gear = toolbar.getByRole('button', { name: 'Preferences' });
    await expect(gear.locator('[data-icon="gear"]')).toBeVisible();
    await gear.click();
    if (list !== 'items') {
      const customize = menu.getByRole('menuitem', {
        name: 'Customize Templates',
      });
      await expect(customize.locator('[data-icon]')).toBeVisible();
    }
    const preferences = menu.getByRole('menuitem', { name: 'Preferences' });
    await expect(preferences.locator('[data-icon]')).toBeVisible();
    await expect(menu.getByRole('separator')).toHaveCount(
      list === 'items' ? 0 : 1,
    );
    await preferences.click();
    await expect(page).toHaveURL(`/preferences/${list}`);

    if (list === 'items') {
      await expect(page.getByText('Preferred sell account')).toBeVisible();
      await expect(page.locator('form .bp6-switch.bp6-large')).toHaveCount(0);
    } else {
      await expect(
        page.locator('textarea[name="termsConditions"]'),
      ).toBeVisible();
    }
  });

  /** Verify that removing preferences access preserves each sales template action. */
  test(`${list} hides preferences for view-only users`, async ({ page }) => {
    await page.route(
      '**/api/dashboard/boot',
      /**
       * Limit the session to viewing this list without changing the user's role.
       */
      async (route) => {
        const response = await route.fetch();
        const boot = await response.json();
        await route.fulfill({
          response,
          json: { ...boot, abilities: [{ action: 'View', subject: resource }] },
        });
      },
    );

    await page.goto(`/${list}`);
    const toolbar = page.locator('.dashboard__actions-bar');
    await expect(toolbar).toBeVisible({ timeout: 30_000 });
    if (list === 'items') {
      await expect(
        toolbar.getByRole('button', { name: 'Preferences' }),
      ).toHaveCount(0);
      return;
    }

    await toolbar.getByRole('button', { name: 'Customize Templates' }).click();
    const menu = page.locator('.bp6-popover').getByRole('menu');
    await expect(menu.getByRole('menuitem')).toHaveCount(1);
    await expect(menu.getByRole('separator')).toHaveCount(0);
    const request = page.waitForRequest('**/api/pdf-templates?*');
    await menu.getByRole('menuitem', { name: 'Customize Templates' }).click();
    expect(new URL((await request).url()).searchParams.get('resource')).toBe(
      resource,
    );
    await expect(
      page.getByText('Branding Templates', { exact: true }),
    ).toBeVisible();
  });
}
