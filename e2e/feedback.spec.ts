import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Keep the authenticated dashboard boot intact except for feedback availability.
 */
async function loadDashboard(page: Page, enabled: boolean) {
  await page.route(
    '**/api/dashboard/boot',
    /**
     * Exercise both deployments without connecting to a PostHog project.
     */
    async (route) => {
      const response = await route.fetch();
      const boot = await response.json();
      await route.fulfill({
        response,
        json: { ...boot, feedback_enabled: enabled },
      });
    },
  );
  await page.goto('/');
  return page
    .getByTestId('dashboard-topbar')
    .getByRole('button', { name: 'Help' });
}

/**
 * Open the form through Help and hold each submission until the test responds.
 */
async function openFeedback(page: Page) {
  const submissions: Route[] = [];
  await page.route(
    '**/api/feedback',
    /**
     * Keep the request pending so tests can inspect it before resolving it.
     */
    (route) => {
      submissions.push(route);
    },
  );
  const help = await loadDashboard(page, true);
  const dialog = page.getByTestId('feedback-dialog');
  const send = dialog.locator('button[type="submit"]');
  const topic = dialog.getByRole('combobox', { name: 'Topic' });

  /**
   * Choose a topic from the list rendered in Blueprint's popover.
   */
  async function chooseTopic(name: string) {
    await topic.click();
    await page.getByRole('option', { name, exact: true }).click();
    await expect(topic).toHaveText(name);
  }

  /**
   * Open a new draft from the dashboard menu.
   */
  async function open() {
    await help.click();
    await page.getByTestId('share-feedback').click();
    await expect(dialog).toBeVisible();
  }

  /**
   * Wait for one additional request and reject any duplicate submissions.
   */
  async function submit() {
    const count = submissions.length;
    await send.click();
    await expect
      .poll(
        /**
         * Count the requests intercepted for this dialog.
         */
        () => submissions.length,
      )
      .toBe(count + 1);
    const route = submissions[count];
    expect(route.request().method()).toBe('POST');
    return route;
  }

  await open();
  return {
    open,
    submit,
    submissions,
    dialog,
    send,
    topic,
    chooseTopic,
    message: dialog.getByRole('textbox', { name: 'Message' }),
    close: page
      .getByRole('dialog', { name: 'Share feedback' })
      .getByRole('button', { name: 'Close' }),
  };
}

/** Confirm that the Help menu still opens when the deployment disables feedback. */
test('hides Share feedback when PostHog is disabled', async ({ page }) => {
  const help = await loadDashboard(page, false);
  await help.click();
  await expect(
    page.getByRole('menuitem', { name: /keyboard shortcuts/i }),
  ).toBeVisible();
  await expect(page.getByTestId('share-feedback')).toHaveCount(0);
});

/** Keep the draft open while dismissing or navigating the topic menu. */
test('offers a large, keyboard-accessible topic button', async ({ page }) => {
  const { dialog, topic, message } = await openFeedback(page);
  const button = topic.getByRole('button', { name: 'Topic' });
  await expect(dialog.getByText(/^(Topic|Message)$/)).toHaveCount(0);
  await expect(message).toHaveAccessibleName('Message');
  await expect(button).toBeFocused();
  await expect(button).toHaveText('Select a topic');
  await expect(button).toHaveAccessibleDescription('Select a topic');
  await expect(button).toHaveClass(/bp6-large/);
  await expect(dialog).not.toContainText('PostHog');
  await button.press('ArrowDown');
  await expect(page.getByRole('option')).toHaveCount(5);
  await page.keyboard.press('Escape');
  await expect(topic).toHaveAttribute('aria-expanded', 'false');
  await expect(dialog).toBeVisible();
  await button.press('ArrowDown');
  await expect(topic).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Enter');
  await expect(topic).toHaveText('Report a bug');
  await expect(button).toHaveAccessibleDescription('Report a bug');
  await expect(message).toHaveAttribute(
    'placeholder',
    'What happened, and what did you expect?',
  );
  await message.fill('Keep this draft');
  await button.press('ArrowDown');
  await expect(topic).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(topic).toHaveText('Request a feature');
  await expect(message).toHaveValue('Keep this draft');
  await expect(dialog.getByText('15 / 2,000')).toBeVisible();
});

/** Keep the selected face and message through a failed delivery and retry. */
test('validates feedback and preserves the draft until delivery succeeds', async ({
  page,
}) => {
  const {
    dialog,
    topic,
    chooseTopic,
    message,
    send,
    close,
    submit,
    submissions,
    open,
  } = await openFeedback(page);
  const poor = dialog.getByRole('button', { name: 'Poor' });
  const good = dialog.getByRole('button', { name: 'Good' });
  await expect(dialog.locator('button[aria-pressed="false"]')).toHaveCount(4);
  await expect(message).toHaveAttribute('maxlength', '2000');
  await message.fill('Missing topic');
  await expect(send).toBeDisabled();
  await chooseTopic('Report a bug');
  await message.fill('   ');
  await expect(send).toBeDisabled();
  await message.fill('  The date filter resets.  ');
  await good.click();
  await poor.click();
  await expect(good).toHaveAttribute('aria-pressed', 'false');
  await expect(poor).toHaveAttribute('aria-pressed', 'true');

  // Keep the icon compact below the message while allowing a larger touch target.
  const icon = await poor.locator('svg').boundingBox();
  const field = await message.boundingBox();
  expect(icon!.width).toBeLessThanOrEqual(24);
  expect(icon!.y).toBeGreaterThan(field!.y + field!.height);

  const first = await submit();
  const payload = {
    topic: 'bug_report',
    message: 'The date filter resets.',
    rating: 2,
  };
  expect(first.request().postDataJSON()).toEqual(payload);
  await expect(send).toBeDisabled();
  await expect(topic.getByRole('button')).toBeDisabled();
  await expect(message).toBeDisabled();
  await expect(poor).toBeDisabled();
  await expect(close).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await first.fulfill({
    status: 503,
    json: { message: 'Feedback unavailable' },
  });
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(send).toBeFocused();
  await expect(topic).toHaveText('Report a bug');
  await expect(message).toHaveValue('  The date filter resets.  ');
  await expect(poor).toHaveAttribute('aria-pressed', 'true');

  const retry = await submit();
  expect(retry.request().postDataJSON()).toEqual(payload);
  await retry.fulfill({ status: 204 });
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Thanks for your feedback!')).toBeVisible();
  expect(submissions).toHaveLength(2);
  await open();
  await expect(topic).toHaveText('Select a topic');
  await expect(message).toHaveValue('');
  await expect(poor).toHaveAttribute('aria-pressed', 'false');
});

/** Close a draft from the header and omit the optional rating after clearing a face. */
test('discards closed drafts and allows unrated feedback', async ({ page }) => {
  const { dialog, chooseTopic, message, close, submit, submissions, open } =
    await openFeedback(page);
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await chooseTopic('Other');
  await message.fill('Discard this draft');
  await close.click();
  await expect(dialog).toBeHidden();
  expect(submissions).toHaveLength(0);

  await open();
  await expect(message).toHaveValue('');
  await chooseTopic('Request a feature');
  await message.fill('Schedule recurring reports.');
  const great = dialog.getByRole('button', { name: 'Great' });
  await great.press('Space');
  await expect(great).toHaveAttribute('aria-pressed', 'true');
  await great.press('Space');
  await expect(great).toHaveAttribute('aria-pressed', 'false');
  const request = await submit();
  expect(request.request().postDataJSON()).toEqual({
    topic: 'feature_request',
    message: 'Schedule recurring reports.',
  });
  await request.fulfill({ status: 204 });
  await expect(dialog).toBeHidden();
});

/** An offline submit must not leave the modal locked while waiting for reconnection. */
test('lets the user edit or close an offline draft on a narrow screen', async ({
  page,
}) => {
  const { dialog, chooseTopic, message, send } = await openFeedback(page);
  await page.setViewportSize({ width: 360, height: 720 });
  await chooseTopic('Other');
  await message.fill('Offline draft');
  await expect(send).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Great' })).toBeInViewport();
  await page.route(
    '**/api/feedback',
    /**
     * Keep the test isolated from the configured receiver even when the connection resumes.
     */
    (route) => route.abort('internetdisconnected'),
  );
  await page.context().setOffline(true);
  await send.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(message).toHaveValue('Offline draft');
  await expect(message).toBeEditable();
  await expect(send).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
