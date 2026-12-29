import { expect, test } from "@playwright/test";
import { enableEnterpriseForTests, readApiAuth } from "./_api";
import { authCookies, createOnboardedUser } from "./_auth";

const apiBase = process.env.PLAYWRIGHT_TEST_API_URL || "http://localhost:3000";

/** Checks the server license independently from each organization's feature preferences. */
test("Enterprise activation and Cloud billing appear in their respective deployments", async ({
  page,
  context,
  baseURL,
  request,
}, testInfo) => {
  test.setTimeout(300_000);
  // Parallel suites can activate this same server while the form is open.
  if (testInfo.config.workers > 1) await enableEnterpriseForTests();

  /**
   * Reads the license and feature flags as a member of a particular organization.
   */
  async function dashboard(session: {
    accessToken: string;
    organizationId: string;
  }) {
    const response = await request.get(`${apiBase}/api/dashboard/boot`, {
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        "organization-id": session.organizationId,
      },
    });
    expect(response.ok()).toBeTruthy();
    return response.json();
  }

  const organization = await createOnboardedUser(apiBase);
  await context.clearCookies();
  await context.addCookies(
    authCookies(organization, new URL(baseURL!).hostname),
  );
  const headers = {
    authorization: `Bearer ${organization.accessToken}`,
    "organization-id": organization.organizationId,
  };
  const meta = await dashboard(organization);
  await page.goto("/preferences/features");
  const menu = page.locator(".preferences-sidebar__menu");
  // A fresh browser context must finish loading the dashboard and lazy preferences routes.
  await expect(menu).toBeVisible({ timeout: 60_000 });
  const budgeting = page.getByRole("checkbox", { name: "Budgeting" });
  if (meta.is_bigcapital_cloud) {
    expect(meta.enterprise_license_active).toBe(false);
    await expect(budgeting).toBeEnabled();
    await expect(menu.getByText("Enterprise", { exact: true })).toHaveCount(0);
    const subscriptions = await request.get(`${apiBase}/api/subscription`, {
      headers,
    });
    expect(subscriptions.ok()).toBeTruthy();
    const billing = await subscriptions.json();
    expect(billing).toMatchObject({
      subscriptions: [],
      free_transactions: { used: 0, limit: expect.any(Number) },
    });
    const write = await request.put(`${apiBase}/api/settings`, {
      headers,
      data: { options: [{ group: "features", key: "budgeting", value: true }] },
    });
    expect(write.ok()).toBeTruthy();
    await menu.getByText("Billing", { exact: true }).click();
    await expect(
      page.getByText(
        `0 of ${billing.free_transactions.limit} free transactions used`,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Subscribe to Go" }),
    ).toBeEnabled();
    await page.goto("/preferences/enterprise");
    await expect(page).toHaveURL(/\/preferences\/general$/);
    const response = await request.post(
      `${apiBase}/api/enterprise-license/validate`,
      {
        headers,
        data: { license_key: "BIGCAPITAL-ENTERPRISE-TEST" },
      },
    );
    expect(response.status()).toBe(403);
    return;
  }
  await expect(menu.getByText("Enterprise", { exact: true })).toBeVisible();
  await expect(menu.getByText("Billing", { exact: true })).toHaveCount(0);
  const templates = `${apiBase}/api/manual-journal-templates`;
  if (!meta.enterprise_license_active) {
    await expect(budgeting).toBeDisabled();
    await expect(budgeting).not.toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "Sales Tax" }),
    ).toBeEnabled();
    const settings = page.waitForResponse(
      /**
       * Checks the settings request that saves the unlocked switches.
       */
      (response) =>
        response.url().endsWith("/api/settings") &&
        response.request().method() === "PUT",
    );
    await page.getByRole("button", { name: "Save", exact: true }).click();
    expect((await settings).ok()).toBeTruthy();
    const forged = await request.put(`${apiBase}/api/settings`, {
      headers,
      data: { options: [{ group: "features", key: "budgeting", value: true }] },
    });
    expect(forged.status()).toBe(403);
    expect((await request.get(templates, { headers })).status()).toBe(403);
  }

  await menu.getByText("Enterprise", { exact: true }).click();
  if (!meta.enterprise_license_active) {
    await expect(
      page.getByText(/all organizations on this server/),
    ).toBeVisible();
    const key = page.getByTestId("enterprise-license-key");
    const activate = page.getByTestId("enterprise-license-activate");
    const error = page.locator("form").getByRole("alert");
    await expect(key).toHaveAttribute("type", "password");
    await expect(key).toHaveAttribute("minlength", "1");
    await expect(key).toHaveAttribute("maxlength", "256");
    await expect(activate).toBeDisabled();
    await key.fill("   ");
    await expect(activate).toBeDisabled();
    await key.fill("invalid");
    await activate.click();
    await expect(error).toContainText("Invalid license key");
    await expect(key).toHaveValue("invalid");
    await expect(key).toHaveAttribute("aria-invalid", "true");
    expect((await request.get(templates, { headers })).status()).toBe(403);

    await key.fill("  BIGCAPITAL-ENTERPRISE-TEST  ");
    await expect(error).toHaveCount(0);
    await key.press("Enter");
  }
  await expect(page.getByTestId("enterprise-license-active")).toContainText(
    "all organizations on this server",
  );
  await page.reload();
  await expect(menu).toBeVisible({ timeout: 60_000 });
  await page.getByRole("link", { name: "Manage features" }).click();
  await expect(budgeting).toBeEnabled();
  await expect(budgeting).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Batch Tracking" }),
  ).not.toBeChecked();
  expect((await request.get(templates, { headers })).status()).toBe(200);

  // An existing organization shares access without submitting a key.
  const existing = await dashboard(readApiAuth());
  expect(existing.enterprise_license_active).toBe(true);
  expect(existing.features).toContainEqual(
    expect.objectContaining({ name: "budgeting", is_locked: false }),
  );

  const write = await request.put(`${apiBase}/api/settings`, {
    headers,
    data: { options: [{ group: "features", key: "budgeting", value: false }] },
  });
  expect(write.ok()).toBeTruthy();
  expect((await dashboard(organization)).features).toContainEqual(
    expect.objectContaining({
      name: "budgeting",
      is_locked: false,
      is_accessible: false,
    }),
  );

  // Later organizations inherit access with their own feature defaults.
  const later = await createOnboardedUser(apiBase);
  const laterMeta = await dashboard(later);
  expect(laterMeta.enterprise_license_active).toBe(true);
  expect(laterMeta.features).toContainEqual(
    expect.objectContaining({
      name: "budgeting",
      is_locked: false,
      is_accessible: true,
    }),
  );

  await page.goto("/preferences/billing");
  await expect(page).toHaveURL(new URL("/", baseURL!).href, {
    timeout: 60_000,
  });
});

/** Exercises confirmation and cancellation without modifying the shared installation. */
test("Enterprise revocation requires a matching key and returns to activation", async ({
  page,
}) => {
  let active = true;
  let attempts = 0;
  await page.route(
    "**/api/dashboard/boot",
    /**
     * Simulates a self-hosted server and its refreshed license status.
     */
    async (route) => {
      const response = await route.fetch();
      const meta = await response.json();
      await route.fulfill({
        response,
        json: {
          ...meta,
          is_bigcapital_cloud: false,
          enterprise_license_active: active,
        },
      });
    },
  );
  await page.route(
    "**/api/enterprise-license/revoke",
    /**
     * Accepts only the simulated installation key.
     */
    async (route) => {
      attempts++;
      const valid =
        route.request().postDataJSON().license_key === "test-license";
      if (valid) active = false;
      await route.fulfill({ json: { valid } });
    },
  );
  await page.goto("/preferences/enterprise");
  const revoke = page.getByRole("button", { name: "Revoke license" });
  const key = page.getByTestId("enterprise-license-key");
  await revoke.click();
  await expect(revoke).toBeDisabled();
  await key.fill("discard");
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(attempts).toBe(0);
  await revoke.click();
  await expect(key).toHaveValue("");
  await key.fill("wrong");
  await revoke.click();
  await expect(page.locator("form").getByRole("alert")).toContainText(
    "doesn’t match",
  );
  await key.fill("test-license");
  await revoke.click();
  await expect(page.getByTestId("enterprise-license-activate")).toBeDisabled();
  await expect(key).toHaveValue("");
  await expect(
    page.getByRole("link", { name: "Bigcapital License Portal", exact: true }),
  ).toHaveAttribute("href", "https://license.bigcapital.app/");
  expect(attempts).toBe(2);
});
