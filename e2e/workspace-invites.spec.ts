import { expect, test, type Page, type Request } from '@playwright/test';
import { enableEnterpriseForTests } from './_api';

test.beforeAll(enableEnterpriseForTests);

const organizationId = 'new-workspace';

function actionPosition(button: Element) {
  const { bottom, right } = button.getBoundingClientRect();
  return { bottom, right };
}

function bulkInviteResponse(
  invited: { email: string; role_id: number },
  failedEmail?: string,
) {
  return {
    status: 201,
    json: {
      invited_users: [
        {
          ...invited,
          id: 1,
          active: true,
          invited_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      failed_invites: failedEmail
        ? [{ email: failedEmail, error: 'Please try again' }]
        : [],
      message: 'Bulk invitations processed.',
    },
  };
}

async function openInviteStep(page: Page) {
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

  return { step, emails, role, remove, add, send, createPosition };
}

test('invites teammates to the newly built workspace and retries only failed invitations', async ({
  page,
}) => {
  const first = { email: 'amelia@example.com', role_id: 2 };
  const second = { email: 'sam@example.com', role_id: 1 };
  const submissions: Request[] = [];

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
    return route.fulfill(
      submissions.length === 1
        ? bulkInviteResponse(first, second.email)
        : bulkInviteResponse(second),
    );
  });

  const { step, emails, role, remove, add, send, createPosition } =
    await openInviteStep(page);
  await expect(role).toHaveText(['Staff', 'Staff']);
  await expect(emails.last()).not.toBeFocused();
  await remove.last().click();
  await expect(remove).toBeVisible();
  await expect(remove).toBeDisabled();
  await add.click();
  await expect(emails).toHaveCount(2);
  await expect(remove.first()).toBeEnabled();

  await emails.first().fill('invalid');
  await send.click();
  await expect(step.getByRole('alert')).toHaveText(
    'Enter a valid email address.',
  );
  await emails.first().fill(first.email);
  await add.click();
  await expect(emails).toHaveCount(3);
  await expect(emails.last()).toBeFocused();
  await emails.last().fill(first.email.toUpperCase());
  expect(await send.evaluate(actionPosition)).toEqual(createPosition);
  await send.click();
  await expect(step.getByRole('alert')).toContainText('already on the list');
  expect(submissions).toHaveLength(0);

  await remove.first().click();
  await expect(step.getByRole('alert')).toHaveCount(0);
  await emails.last().fill(first.email);
  await add.click();
  await emails.last().fill(second.email);
  await role.last().click();
  await page.getByRole('menuitem', { name: 'Admin' }).click();
  await send.click();

  await expect(emails).toHaveCount(1);
  await expect(emails).toHaveValue(second.email);
  await expect(step.getByRole('alert')).toContainText('Invitation not sent');
  await expect(role).toHaveText('Admin');
  await expect(remove).toBeDisabled();
  expect(submissions[0].headers()['organization-id']).toBe(organizationId);
  expect(submissions[0].postDataJSON()).toEqual({ invites: [first, second] });

  await send.click();
  await expect(step).toBeHidden();
  expect(submissions).toHaveLength(2);
  expect(submissions[1].headers()['organization-id']).toBe(organizationId);
  expect(submissions[1].postDataJSON()).toEqual({ invites: [second] });
});

test('requires a role when no default exists and keeps entries on a failed request', async ({
  page,
}) => {
  const invite = { email: 'team@example.com', role_id: 1 };
  const submissions: Request[] = [];
  await page.route('**/api/roles', (route) =>
    route.fulfill({ json: [{ id: 1, slug: 'admin', name: 'Admin' }] }),
  );
  await page.route('**/api/invite/bulk', (route) => {
    submissions.push(route.request());
    if (submissions.length === 1) {
      return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
    }
    return route.fulfill(bulkInviteResponse(invite));
  });

  const { step, emails, role, send } = await openInviteStep(page);
  await expect(role.first()).toHaveText('Select a role');
  await emails.first().fill(invite.email);
  await send.click();
  await expect(step.getByRole('alert')).toHaveText('Choose a role.');
  expect(submissions).toHaveLength(0);

  await role.first().click();
  await page.getByRole('menuitem', { name: 'Admin' }).click();
  await send.click();
  await expect(step.getByRole('alert')).toContainText(
    "We couldn't send the invitations.",
  );
  await expect(emails.first()).toHaveValue(invite.email);
  await expect(role.first()).toHaveText('Admin');
  await send.click();
  await expect(step).toBeHidden();
  expect(submissions).toHaveLength(2);
  expect(submissions[1].postDataJSON()).toEqual({ invites: [invite] });
});
