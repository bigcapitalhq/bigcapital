import { expect, test, type Page } from '@playwright/test';

/** Checks the explanation on the disabled button independently of the page callout. */
async function expectAddSenderHint(page: Page, reason: string) {
  const addSender = page.getByTestId('mail-sender-add');
  await expect(addSender).toBeDisabled();
  await addSender.hover();
  await expect(page.getByRole('tooltip')).toContainText(reason);
}

/** Simulates the mailbox and asynchronous DNS responses without sending any email. */
test('verify a sender, authenticate its domain and return to platform delivery', async ({
  page,
}) => {
  const sender = {
    id: 3,
    name: 'Acme Billing',
    email: 'billing@example.com',
    verified: false,
    primary: true,
  };
  const domain = {
    id: 42,
    name: 'example.com',
    status: 'unconnected',
    senders: [sender],
  };
  const records = [
    {
      type: 'TXT',
      record: 'DKIM',
      name: 'resend._domainkey',
      value: 'p=' + 'a'.repeat(250),
      ttl: 'Auto',
    },
    {
      type: 'MX',
      record: 'SPF',
      name: 'send',
      value: 'feedback.example.com',
      ttl: 'Auto',
      priority: 10,
    },
  ];
  const fallback = 'no-reply@platform.test';
  let created = false;

  await page.route(
    /\/api\/mail-senders(?:\/|$)/,
    /** Keep the mock API in wire format to exercise SDK request and response transforms. */
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(
        '/api/mail-senders',
        '',
      );
      switch (request.method() + path) {
        case 'GET':
          break;
        case 'POST':
          expect(request.postDataJSON()).toEqual({
            name: sender.name,
            email: sender.email,
          });
          created = true;
          break;
        case 'POST/3/verify':
          expect(request.postDataJSON()).toEqual({ code: '001234' });
          sender.verified = true;
          break;
        case 'POST/domains/42/connect':
          await expectAddSenderHint(page, 'Wait for the current update');
          domain.status = 'not_started';
          break;
        case 'POST/domains/42/verify':
          domain.status = 'pending';
          break;
        case 'POST/domains/42/refresh':
          domain.status = 'verified';
          break;
        case 'DELETE/domains/42':
          domain.status = 'unconnected';
          break;
        default:
          throw new Error('Unexpected mail sender request ' + path);
      }
      await route.fulfill({
        json: {
          enabled: true,
          fallback_email: fallback,
          domains: created
            ? [
                {
                  ...domain,
                  records:
                    domain.status === 'unconnected'
                      ? []
                      : records.map(
                          /** Return the verification status for each individual record. */
                          (record) => ({ ...record, status: domain.status }),
                        ),
                },
              ]
            : [],
        },
      });
    },
  );
  await page.goto('/preferences/mail-senders');
  const settings = page.getByTestId('mail-senders');
  await expect(settings).toContainText(fallback, { timeout: 30_000 });
  await page.getByTestId('mail-sender-add').click();
  await page.getByTestId('mail-sender-name').fill(sender.name);
  await page.getByTestId('mail-sender-email').fill(sender.email);
  await page.getByTestId('mail-sender-save').click();
  await expect(page.getByTestId('mail-sender-resend')).toBeDisabled();
  await expect(page.getByTestId('mail-domain-connect')).toHaveCount(0);
  await page.getByTestId('mail-sender-code').fill('001234');
  await page.getByTestId('mail-sender-confirm').click();
  await page.getByTestId('mail-domain-connect').click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('input[readonly]').first()).toHaveValue(
    records[0].name,
  );
  await expect(dialog.locator('input[readonly]').nth(1)).toHaveValue(
    records[0].value,
  );
  await expect(dialog).toContainText('Priority 10');
  await page.getByTestId('mail-domain-verify').click();
  await expect(dialog).toContainText('Waiting for DNS changes');
  await expect(settings).toContainText(fallback);
  await page.getByTestId('mail-domain-refresh').click();
  await expect(dialog).toContainText('This domain is authenticated');
  await expect(settings).not.toContainText(fallback);
  await page.getByTestId('mail-domain-disconnect').click();
  await page
    .getByRole('button', { name: 'Disconnect domain', exact: true })
    .last()
    .click();
  await expect(settings).toContainText(fallback);
  await expect(settings).toContainText(sender.email);
  await expect(page.getByTestId('mail-domain-connect')).toBeVisible();
});

/** Shows the administrator setup hint when Resend has not been configured. */
test('keeps custom senders disabled without Resend', async ({ page }) => {
  await page.route(
    '**/api/mail-senders',
    /** Reproduce the disabled server response. */
    (route) =>
      route.fulfill({
        json: { enabled: false, fallback_email: '', domains: [] },
      }),
  );
  await page.goto('/preferences/mail-senders');
  await expect(page.getByTestId('mail-senders')).toContainText(
    'configure Resend',
    { timeout: 30_000 },
  );
  await expectAddSenderHint(page, 'configure Resend');
  await page
    .getByRole('heading', { name: 'Send from your own domain' })
    .hover();
  await expect(page.getByRole('tooltip')).toBeHidden();
  await page.getByTestId('mail-sender-add').locator('..').focus();
  await expect(page.getByRole('tooltip')).toContainText('configure Resend');
});
