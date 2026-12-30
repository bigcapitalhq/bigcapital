import { expect, test } from '@playwright/test';

for (const [form, contact] of [
  ['invoice', 'customer'],
  ['bill', 'vendor'],
]) {
  test(`selects a new ${contact} on the ${form} after quick creation`, async ({
    page,
  }) => {
    const name = `Quick ${contact} ${Date.now()}`;
    await page.goto(`/${form}s/new`);
    const select = page.getByTestId(`${form}-${contact}-select`);
    await select.click();
    await page.getByPlaceholder('Filter...').fill(name);
    await page.getByRole('menuitem', { name: `Create "${name}"` }).click();

    const drawer = page.locator('.drawer-portal');
    await expect(drawer.getByTestId(`${contact}-first-name-input`)).toHaveValue(
      name,
    );
    await drawer.getByTestId(`${contact}-display-name-select`).click();
    const displayNameOption = page.getByRole('menuitem', { name, exact: true });
    await displayNameOption.click();
    // The drawer's menu can linger in its portal and match the form's contact option.
    await expect(displayNameOption).toBeHidden();

    await page.route(
      `**/api/${contact}s?*`,
      /**
       * Delay the list refresh so Formik receives the ID before the new option.
       */
      async (route) => {
        await expect(drawer).toBeHidden();
        await route.continue();
      },
    );
    await drawer.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(drawer).toBeHidden();
    await expect(select).toHaveText(name);
    await select.click();
    await expect(page.getByRole('menuitem', { name })).toBeVisible();
  });
}
