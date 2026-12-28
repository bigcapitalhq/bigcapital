import { expect, test } from "@playwright/test";

for (const deployment of ["free Cloud", "paid Cloud", "self-hosted"]) {
  /** Keeps manual accounts available while checking who can start Plaid Link. */
  test(`bank connections on ${deployment}`, async ({ page }) => {
    await page.route(
      "**/api/dashboard/boot",
      /**
       * Enable bank syncing without configuring a live Plaid account.
       */
      async (route) => {
        const response = await route.fetch();
        const boot = await response.json();
        await route.fulfill({
          response,
          json: {
            ...boot,
            is_bigcapital_cloud: deployment !== "self-hosted",
            features: [
              ...boot.features,
              { name: "BankSyncing", is_accessible: true },
            ],
          },
        });
      },
    );
    await page.route(
      "**/api/subscription",
      /**
       * Supply the organization's current subscription status.
       */
      (route) =>
        route.fulfill({
          json: {
            subscriptions:
              deployment === "paid Cloud"
                ? [{ slug: "main", active: true, status: "active" }]
                : [],
          },
        }),
    );
    let linkRequests = 0;
    await page.route(
      "**/api/banking/plaid/link-token",
      /**
       * Record requests without obtaining a real link token.
       */
      (route) => {
        linkRequests++;
        return route.abort();
      },
    );

    await page.goto("/bank-accounts");
    await expect(
      page.getByRole("button", { name: "Add Bank account" }),
    ).toBeEnabled();
    const connect = page.getByRole("button", {
      name: "Connect Bank/Credit Card",
    });
    await expect(connect).toBeEnabled();
    const lock = connect.locator('[data-icon="lock"]');
    if (deployment === "free Cloud") {
      await expect(lock).toBeVisible();
      await connect.hover();
      await expect(
        page.getByText(
          "Subscribe to Go to connect a bank account or credit card.",
        ),
      ).toBeVisible();
      await connect.click();
      await expect(page).toHaveURL("/preferences/billing");
      expect(linkRequests).toBe(0);
    } else {
      await expect(lock).toHaveCount(0);
      await Promise.all([
        page.waitForRequest("**/api/banking/plaid/link-token"),
        connect.click(),
      ]);
      await expect(page).toHaveURL("/bank-accounts");
    }
  });
}

test("redirects old bank account bookmarks and preserves transaction filters", async ({
  page,
}) => {
  await page.goto("/cashflow-accounts");
  await expect(page).toHaveURL("/bank-accounts");

  const suffix = "/101/transactions?filter=uncategorized#details";
  await page.goto(`/cashflow-accounts${suffix}`);
  await expect(page).toHaveURL(`/bank-accounts${suffix}`);
});

test("bank accounts show feed status, logos, balances, and account-specific actions", async ({
  page,
}) => {
  const logo =
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><circle cx="18" cy="18" r="18" fill="navy"/></svg>',
    );
  await page.route(
    (url) => url.pathname === "/api/banking/accounts",
    (route) =>
      route.fulfill({
        json: [
          {
            id: 101,
            name: "Operating",
            active: true,
            account_type: "bank",
            account_mask: "0078",
            code: "1100",
            currency_code: "USD",
            bank_balance: 1250.5,
            amount: 975.25,
            is_feeds_active: true,
            plaid_institution_name: "Example Bank",
            plaid_institution_logo: logo,
          },
          {
            id: 102,
            name: "Travel 2345",
            active: true,
            account_type: "credit-card",
            account_mask: "2345",
            currency_code: "USD",
            bank_balance: 0,
            amount: null,
            is_feeds_active: true,
            is_feeds_paused: true,
            plaid_institution_logo: "data:image/png;base64,invalid",
          },
          {
            id: 103,
            name: "Petty cash",
            active: true,
            account_type: "cash",
            currency_code: "USD",
            bank_balance: null,
            amount: 0,
            is_feeds_active: false,
          },
        ],
      }),
  );

  await page.goto("/bank-accounts");
  const accounts = page.getByTestId("cashflow-account-row");
  await expect(accounts).toHaveCount(3, { timeout: 30000 });
  const operating = accounts.filter({ hasText: "Operating 0078" });
  await expect(operating).toContainText("Synced via Plaid");
  await expect(
    operating.getByRole("img", { name: "Example Bank" }),
  ).toHaveAttribute("src", logo);
  await expect(
    accounts.nth(1).getByText("Travel 2345", { exact: true }),
  ).toBeVisible();
  await expect(accounts.nth(1)).toContainText("Connected via Plaid");
  await expect(
    accounts.nth(1).locator('[data-icon="credit-card"]'),
  ).toBeVisible();
  await expect(accounts.last()).toContainText("Manual account");
  await expect(
    accounts.last().locator('[data-icon="currency-dollar"]'),
  ).toBeVisible();
  const table = page.locator(".cashflow-accounts-table");
  await expect(
    table.locator(".bp6-table-column-name-text").filter({ hasText: /\S/ }),
  ).toHaveText([
    "Account",
    "Status",
    "Type",
    "Bank balance",
    "Bigcapital Balance",
  ]);
  await expect(
    table.locator(
      ".bp6-table-cell.bp6-table-cell-col-3:not(.bp6-table-cell-ghost)",
    ),
  ).toHaveText(["$1,250.50", "$0.00", "—"]);
  await expect(
    table.locator(
      ".bp6-table-cell.bp6-table-cell-col-4:not(.bp6-table-cell-ghost)",
    ),
  ).toHaveText(["$975.25", "—", "$0.00"]);
  await expect(table.locator(".bp6-tag")).toHaveText([
    "Synced",
    "Paused",
    "Not connected",
  ]);
  for (const type of ["Bank", "Credit", "Cash"]) {
    await expect(table.getByText(type, { exact: true })).toBeVisible();
  }

  await page
    .getByRole("button", { name: "Actions for Operating 0078" })
    .click();
  const reconcile = page.getByRole("menuitem", { name: "Reconcile account" });
  await expect(reconcile).toBeVisible();
  await expect(reconcile.locator('[data-icon="list-checklist"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("menuitem", { name: "View Details" }),
  ).toHaveCount(0);
  await accounts.last().click({ button: "right" });
  await expect(page.getByText("View Details", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Reconcile account", { exact: true }),
  ).toBeHidden();
  await page.keyboard.press("Escape");
  const transactions = operating.getByRole("link");
  const transactionsPath = "/bank-accounts/101/transactions";
  await expect(transactions).toHaveAttribute("href", transactionsPath);
  await transactions.click();
  await expect(page).toHaveURL(transactionsPath);
});
