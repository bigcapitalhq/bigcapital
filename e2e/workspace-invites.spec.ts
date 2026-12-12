import { expect, test, type Request } from '@playwright/test';

function actionPosition(button: Element) {
  const { bottom, right } = button.getBoundingClientRect();
  return { bottom, right };
}

test('invites teammates to the newly built workspace and retries only failed invitations', async ({
  page,
}) => {
  const organizationId = 'new-workspace';
  const first = { email: 'amelia@example.com', role_id: 2 };
  const second = { email: 'sam@example.com', role_id: 1 };
  const submissions: Request[] = [];

  await page.route('**/api/workspaces', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          json: { organization_id: organizationId, job_id: '42' },
        })
      : route.continue(),
  );
  await page.route('**/api/organization/build/42', (route) =>
    route.fulfill({ json: { is_completed: true } }),
  );
  await page.route('**/api/roles', (route) =>
    route.fulfill({
      json: [
        { id: 1, slug: 'admin', name: 'Admin' },
        { id: 2, slug: 'staff', name: 'Staff' },
      ],
    }),
  );
  await page.route('**/api/invite/bulk', (route) => {
    submissions.push(route.request());
    return route.fulfill({
      json: {
        failed_invites:
          submissions.length === 1
            ? [{ email: second.email, error: 'Please try again' }]
            : [],
      },
    });
  });

  await page.goto('/');
  await page.locator('.sidebar__head-organization button.title').click();
  await page.getByRole('menuitem', { name: 'Create Workspace' }).click();
  await page.locator('input[name="name"]').fill('Northwind Studio');
  await page
    .getByRole('button', { name: 'Select Business Location...' })
    .click();
  await page.getByText('Albania', { exact: true }).click();
  await page.getByRole('button', { name: 'Select Base Currency...' }).click();
  await page.getByText('AED - United Arab Emirates Dirham').click();
  await page.getByRole('button', { name: 'Select Fiscal Year...' }).click();
  await page.getByText('June - May', { exact: true }).click();
  await page.getByRole('button', { name: 'Select Time Zone...' }).click();
  await page.getByPlaceholder('Search for timezones...').fill('Marquesas');
  await page.getByRole('menuitem', { name: /Marquesas/ }).click();

  const create = page.getByRole('button', { name: 'Create Workspace' });
  const createPosition = await create.evaluate(actionPosition);
  const roles = page.waitForRequest('**/api/roles');
  await create.click();
  expect((await roles).headers()['organization-id']).toBe(organizationId);

  const step = page.getByRole('form', { name: 'Invite your team' });
  const emails = step.getByLabel('Email address');
  const role = step.getByRole('button', { name: 'Role', exact: true });
  const remove = step.getByRole('button', { name: /Remove invitation/ });
  const add = step.getByRole('button', { name: 'Add another' });
  const send = step.getByRole('button', { name: 'Send invitations' });
  await expect(step).toContainText('Northwind Studio');
  await expect(
    step.getByRole('button', { name: 'Skip for now' }),
  ).toBeEnabled();
  await expect(send).toBeDisabled();
  expect(await send.evaluate(actionPosition)).toEqual(createPosition);
  await expect(emails).toHaveCount(2);
  await expect(role).toHaveText(['Staff', 'Staff']);
  await expect(emails.last()).not.toBeFocused();
  await remove.last().click();
  await expect(remove).toBeVisible();
  await expect(remove).toBeDisabled();
  await add.click();
  await expect(emails).toHaveCount(2);
  await expect(remove.first()).toBeEnabled();

  await emails.first().fill(first.email);
  await add.click();
  await expect(emails).toHaveCount(3);
  await expect(emails.last()).toBeFocused();
  await emails.last().fill(first.email.toUpperCase());
  expect(await send.evaluate(actionPosition)).toEqual(createPosition);
  await send.click();
  await expect(step.getByRole('alert')).toContainText('already on the list');
  expect(submissions).toHaveLength(0);

  await emails.last().fill(second.email);
  await role.last().click();
  await page.getByRole('menuitem', { name: 'Admin' }).click();
  await send.click();

  await expect(emails).toHaveCount(1);
  await expect(emails).toHaveValue(second.email);
  await expect(role).toHaveText('Admin');
  await expect(remove).toBeDisabled();
  expect(submissions[0].headers()['organization-id']).toBe(organizationId);
  expect(submissions[0].postDataJSON()).toEqual({ invites: [first, second] });

  await send.click();
  await expect(step).toBeHidden();
  expect(submissions).toHaveLength(2);
  expect(submissions[1].postDataJSON()).toEqual({ invites: [second] });
});
