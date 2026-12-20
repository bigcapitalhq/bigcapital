import { expect, test } from '@playwright/test';

const lists = ['items', 'estimates', 'invoices', 'receipts', 'credit-notes'];

for (const list of lists) {
  /** Check each toolbar menu before navigating to the list's preferences. */
  test(`${list} shows toolbar icons and opens preferences`, async ({
    page,
  }) => {
    await page.goto(`/${list}`);
    const toolbar = page.locator('.dashboard__actions-bar');
    const menu = page.locator('.bp6-popover').getByRole('menu');
    const options = menu.getByRole('menuitem');

    await toolbar.getByRole('button', { name: 'Table Views' }).click();
    await expect(options.first()).toBeVisible();
    await expect(options.locator('[data-icon]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    await toolbar.locator('[data-icon^="table-row-"]').click();
    await expect(
      options.locator('[data-icon="table-row-small"]'),
    ).toBeVisible();
    await expect(
      options.locator('[data-icon="table-row-medium"]'),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    const gear = toolbar.getByRole('button', { name: 'Preferences' });
    await expect(gear.locator('[data-icon="cog-16"]')).toBeVisible();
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
}
