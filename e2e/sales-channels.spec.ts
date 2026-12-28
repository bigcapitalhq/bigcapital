import { expect, test, type Page, type Route } from "@playwright/test";

// A transaction's calendar date must survive a browser west of UTC.
test.use({ timezoneId: "America/Los_Angeles" });

const channelAndCommands =
  /\/api\/sales-channels\/woocommerce(?:\?|\/(?:preferences|status|sync|mappings|records\/\d+\/action)$|$)/;
const recordsUrl = /\/api\/sales-channels\/woocommerce\/records(?:\?|$)/;

interface RegisterOrder {
  status: string;
  transaction_id: string;
  issues: string[];
  refund_total: number;
}

/** Apply the tested filters and sort before returning only the requested register page. */
function fulfillOrderPage(route: Route, records: RegisterOrder[]) {
  const params = new URL(route.request().url()).searchParams;
  const page = Number(params.get("page"));
  const pageSize = Number(params.get("page_size"));
  expect(route.request().method()).toBe("GET");
  expect(Number(params.get("channel_id"))).toBeGreaterThan(0);
  expect(page).toBeGreaterThan(0);
  expect(pageSize).toBeGreaterThan(0);
  expect(pageSize).toBeLessThanOrEqual(100);
  const status = params.get("status");
  const search = params.get("search")?.toLowerCase();
  const matches = records.filter(
    /** Include posted orders with outstanding issues in the review filter. */
    (record) => {
      const posted = record.status === "posted";
      if (params.get("selectable_only") === "true" && posted) return false;
      if (
        status &&
        status !== "all" &&
        record.status !== status &&
        !(status === "review" && posted && record.issues.length)
      )
        return false;
      return (
        !search ||
        [record.transaction_id, ...record.issues]
          .join(" ")
          .toLowerCase()
          .includes(search)
      );
    },
  );
  if (params.get("sort_by") === "refundTotal") {
    const direction = params.get("sort_order") === "desc" ? -1 : 1;
    matches.sort(
      /** Sort refunds across the entire register, including the last order. */
      (left, right) => direction * (left.refund_total - right.refund_total),
    );
  }
  return route.fulfill({
    json: {
      data: matches.slice((page - 1) * pageSize, page * pageSize),
      pagination: { page, page_size: pageSize, total: matches.length },
    },
  });
}

/** Gives each store connection test an administrator with both accounting settings enabled. */
test.beforeEach(async ({ page }) => {
  await page.route(
    recordsUrl,
    /** Start with an empty register unless the test supplies orders. */
    (route) => fulfillOrderPage(route, []),
  );
  await page.route(
    "**/api/sales-channels/woocommerce/connections",
    /**
     * Supply a lightweight directory for the single-store register fixtures.
     */
    (route) =>
      route.fulfill({
        json: {
          configured: true,
          authorization_available: true,
          connections: [
            {
              id: 1,
              name: "WooCommerce",
              store_url: "https://shop.example.com",
              status: "connected",
              version: 1,
            },
          ],
        },
      }),
  );
  await page.route(
    "**/api/dashboard/boot",
    /**
     * Exercises both optional accounting settings with an administrator role.
     */
    (route) =>
      route.fulfill({
        json: {
          abilities: [{ action: "manage", subject: "all" }],
          features: [
            { name: "woocommerce", is_accessible: true },
            { name: "branches", is_accessible: true },
            { name: "sales_tax", is_accessible: true },
          ],
        },
      }),
  );
});

/** Keep a locked connector and even a matching approval return from calling the API. */
test("WooCommerce requires Enterprise before loading or accepting an approval", async ({
  page,
}) => {
  const requests: string[] = [];
  const flowId = "a".repeat(64);
  await page.route(
    "**/api/dashboard/boot",
    /**
     * Simulate an unlicensed self-hosted administrator.
     */
    (route) =>
      route.fulfill({
        json: {
          abilities: [{ action: "manage", subject: "all" }],
          is_bigcapital_cloud: false,
          features: [
            { name: "woocommerce", is_accessible: false, is_locked: true },
          ],
        },
      }),
  );
  await page.route(
    /\/api\/sales-channels\/woocommerce(?:\?|\/|$)/,
    /**
     * Record unexpected reads and approval attempts without contacting a real store.
     */
    async (route) => {
      requests.push(route.request().url());
      await route.abort();
    },
  );
  await page.addInitScript(
    /**
     * Seed a valid same-tab verifier from an earlier approval.
     */
    (id) => {
      sessionStorage.setItem(
        "bigcapital.woocommerce.authorization." + id,
        "b".repeat(64),
      );
    },
    flowId,
  );
  await page.goto(
    `/sales-channels?woocommerce=return&success=1&user_id=${flowId}`,
  );
  const locked = page.getByTestId("channel-locked");
  await expect(locked).toContainText(
    "WooCommerce connector requires an Enterprise license",
    { timeout: 30_000 },
  );
  await expect(
    locked.getByRole("link", { name: "Activate license" }),
  ).toHaveAttribute("href", "/preferences/enterprise");
  await expect(page.getByTestId("channel-connect")).toHaveCount(0);
  expect(requests).toEqual([]);
});

/** Shows the channel on the invoice that came from WooCommerce, even for a shared customer. */
test("WooCommerce marks only imported invoices beside the customer", async ({
  page,
}) => {
  const common = {
    customer: { id: 17, display_name: "Harbor Market" },
    customer_id: 17,
    due_date: "2026-01-30",
    invoice_date_formatted: "Jan 15, 2026",
    total_formatted: "$110.00",
    entries: [],
    is_delivered: true,
    is_fully_paid: true,
  };
  const imported = {
    ...common,
    id: 101,
    invoice_no: "INV-101",
    sales_channel_provider: "woocommerce",
    reference_no: "Edited reference",
  };
  const manual = {
    ...common,
    id: 102,
    invoice_no: "INV-102",
    reference_no: "WooCommerce 1 #123",
  };
  await page.route(
    /\/api\/sale-invoices(?:\?.*)?$/,
    /**
     * Supply two invoices for the same customer with different origins.
     */
    (route) =>
      route.fulfill({
        json: { data: [imported, manual], pagination: { total: 2 } },
      }),
  );
  await page.route(
    "**/api/sale-invoices/101",
    /**
     * Keep the detail response consistent with the list.
     */
    (route) => route.fulfill({ json: imported }),
  );
  await page.goto("/invoices");
  const customer = page
    .locator('[data-invoice-id="101"]')
    .filter({ hasText: common.customer.display_name });
  const logo = customer.getByRole("img", { name: "WooCommerce" });
  await expect(logo).toBeVisible();
  await expect(logo).toHaveCSS("fill", "rgb(95, 107, 124)");
  const regular = page.locator('[data-invoice-id="102"]');
  await expect(regular.getByText(common.customer.display_name)).toBeVisible();
  await expect(regular.getByRole("img", { name: "WooCommerce" })).toHaveCount(
    0,
  );

  await customer.click();
  const link = page.getByRole("button", { name: common.customer.display_name });
  await expect(link).toBeVisible();
  await expect(
    link.locator("..").getByRole("img", { name: "WooCommerce" }),
  ).toBeVisible();
});

/** Keeps store secrets out of the browser when callback URLs are missing. */
test("WooCommerce explains why approval is unavailable without asking for keys", async ({
  page,
}) => {
  await page.route(
    "**/api/sales-channels/woocommerce/connections",
    /**
     * Simulate an installation without a reachable approval callback.
     */
    (route) =>
      route.fulfill({
        json: {
          configured: true,
          authorization_available: false,
          connections: [],
        },
      }),
  );
  await page.goto("/sales-channels/connectors");
  await expect(page.getByTestId("sales-channel-connectors")).toContainText(
    "a reachable HTTPS callback for WooCommerce approval",
  );
  await expect(page.getByTestId("channel-add")).toBeDisabled();
  await expect(page.getByTestId("channel-settings")).toHaveCount(0);
  await expect(page.getByLabel(/Consumer (key|secret)/)).toHaveCount(0);
});

/** Suggests the server's editable development URL and starts native approval. */
test("WooCommerce suggests the local URL without preselecting a store", async ({
  page,
}) => {
  const storeUrl = "http://localhost:5050";
  const flowId = "c".repeat(64);
  await page.route(
    "**/api/sales-channels/woocommerce/connections",
    /**
     * Provide the local API defaults for a new workspace.
     */
    (route) =>
      route.fulfill({
        json: {
          configured: true,
          authorization_available: true,
          suggested_store_url: storeUrl,
          store_url: "",
          connections: [],
        },
      }),
  );
  await page.goto("/sales-channels/connectors");
  const grant = new URL("/index.php", storeUrl);
  grant.search = new URLSearchParams({
    "wc-auth-version": "1",
    "wc-auth-route": "authorize",
    scope: "read_write",
    user_id: flowId,
    return_url: new URL("/sales-channels?woocommerce=return", page.url()).href,
    callback_url:
      "https://bc-woo-callback.test/api/sales-channels/woocommerce/authorize/callback",
  }).toString();
  await page.route(
    "**/api/sales-channels/woocommerce/authorize",
    /**
     * Verify that the user's tab sends only the store identity.
     */
    (route) => {
      expect(route.request().postDataJSON()).toEqual({
        store_url: storeUrl,
        name: "WooCommerce",
        version: 0,
      });
      return route.fulfill({
        json: {
          authorization_url: grant.href,
          flow_id: flowId,
          verifier: "d".repeat(64),
        },
      });
    },
  );
  await page.route(
    storeUrl + "/**",
    /**
     * Stop at a simulated store without requesting a real grant.
     */
    (route) => route.fulfill({ contentType: "text/html", body: "Approve" }),
  );
  await page.getByTestId("channel-add").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".bp6-input-group.bp6-large input")).toHaveCount(
    2,
  );
  await expect(dialog.getByText(/Approve Read\/Write access/)).toHaveClass(
    /bp6-text-muted/,
  );
  await expect(dialog.getByLabel("Store URL")).toHaveValue("");
  await expect(dialog.getByLabel("Store name")).toHaveValue("");
  await expect(dialog.getByLabel("Store URL")).toHaveAttribute(
    "placeholder",
    storeUrl,
  );
  await dialog.getByLabel("Store URL").fill(storeUrl);
  await expect(dialog.getByLabel("Store URL")).toBeEditable();
  await dialog.getByRole("button", { name: "Continue to WooCommerce" }).click();
  await expect(page).toHaveURL(grant.href);
});

/**
 * Opens the connection badge and scopes each detail to its label.
 */
async function openConnectionStatus(page: Page, state = "Connected") {
  await page.getByRole("button", { name: state, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Connection status" });
  await expect(dialog).toContainText(state);

  /**
   * Finds the value paired with a single status label.
   */
  function value(label: string) {
    return dialog
      .locator("dl > div")
      .filter({ has: page.getByText(label, { exact: true }) })
      .locator("dd");
  }

  /**
   * Dismisses the details before another dialog opens.
   */
  async function close() {
    await dialog.getByText("Close", { exact: true }).click();
    await expect(dialog).toBeHidden();
  }

  return { dialog, value, close };
}

/** Scheduled sync stays active while a merchant chooses whether to enable webhooks. */
test("WooCommerce syncs every 15 minutes without webhooks", async ({
  page,
}) => {
  const storeUrl = "https://shop.example.com";
  await page.route(
    "**/api/sales-channels/woocommerce?channel_id=1",
    /**
     * Load a legacy connection after a successful scheduled sync.
     */
    (route) =>
      route.fulfill({
        json: {
          id: 1,
          configured: true,
          authorization_available: true,
          webhooks_enabled: false,
          auto_post_enabled: false,
          product_tracking_enabled: false,
          customer_tracking_enabled: false,
          stock_sync_enabled: false,
          last_sync_at: "2026-02-15T11:45:00.000Z",
          suggested_store_url: "http://localhost:5050",
          status: "connected",
          store_url: storeUrl,
          name: "My shop",
          version: 4,
        },
      }),
  );
  await page.goto("/sales-channels");
  const register = page.getByTestId("sales-channels");
  await expect(page.getByTestId("channel-sync")).toBeEnabled();
  await expect(register).not.toContainText(/every 15 minutes|order webhooks/i);
  await expect(register.locator("time")).toHaveAttribute(
    "datetime",
    "2026-02-15T11:45:00.000Z",
  );
  await expect(register.locator("time")).toHaveText(/Last sync .*\d+:\d\d/);
  const status = await openConnectionStatus(page);
  await expect(status.value("Automatic sync")).toHaveText("Every 15 minutes");
  await expect(status.value("Last sync").locator("time")).toHaveAttribute(
    "datetime",
    "2026-02-15T11:45:00.000Z",
  );
  await expect(status.value("Transaction Start Date")).toHaveText(
    "Previous 24 hours",
  );
  for (const label of [
    "Order webhooks",
    "Post Transactions Automatically",
    "Product Tracking",
    "Customer Tracking",
    "Stock sync",
  ]) {
    await expect(status.value(label)).toHaveText("Disabled");
  }
  await status.close();
  await page
    .getByRole("button", { name: "Reconnect for instant updates" })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Store URL")).toHaveValue(storeUrl);
  await expect(dialog.getByLabel("Store URL")).toHaveAttribute("readonly", "");
  await expect(dialog.getByLabel("Store name")).toHaveValue("My shop");
  await expect(dialog).toContainText("Read/Write");
  await expect(dialog).toContainText("Connector Preferences");
  await expect(dialog.getByLabel(/Consumer (key|secret)/)).toHaveCount(0);
});

/** Pick up background posting on the next register refresh without sending manual approvals. */
test("WooCommerce automatically posts ready transactions only after opting in", async ({
  page,
}) => {
  const records = registerOrders(4);
  records[0].status = "ready";
  records[1].status = "review";
  records[2].status = "excluded";
  const store = {
    id: 1,
    configured: true,
    status: "connected",
    name: "WooCommerce",
    store_url: "https://shop.example.com",
    can_post: true,
    auto_post_enabled: false,
    stock_sync_enabled: false,
    version: 3,
  };
  await page.route(
    recordsUrl,
    /** Reflect background posting on each register read. */
    (route) => fulfillOrderPage(route, records),
  );
  const changes: boolean[] = [];
  await page.route(
    channelAndCommands,
    /**
     * Save the preference and leave the order ready until the worker finishes.
     */
    (route) => {
      const request = route.request();
      if (request.method() !== "GET") {
        expect(request.method()).toBe("PUT");
        expect(request.url()).toMatch(/\/preferences$/);
        const body = request.postDataJSON();
        expect(body).toEqual({
          channel_id: store.id,
          version: store.version,
          auto_post_enabled: !store.auto_post_enabled,
          product_tracking_enabled: false,
          customer_tracking_enabled: false,
          stock_sync_enabled: false,
        });
        changes.push(body.auto_post_enabled);
        store.auto_post_enabled = body.auto_post_enabled;
        store.version++;
      }
      return route.fulfill({ json: store });
    },
  );
  await page.goto("/sales-channels");
  const register = page.getByTestId("sales-channels");
  const dialog = page.getByRole("dialog", { name: "Connector Preferences" });
  const label = "Post Transactions Automatically";
  const toggle = dialog.getByRole("switch", { name: label });
  const save = dialog.getByRole("button", { name: "Save" });

  /**
   * Reopen the store's current preferences after each decision.
   */
  async function openPreferences() {
    await page.getByTestId("channel-settings").click();
    await page.getByRole("menuitem", { name: "Connector Preferences" }).click();
    await expect(save).toBeDisabled();
  }

  await expect(register).toContainText("Ready to post");
  await openPreferences();
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toHaveAccessibleDescription(
    /in the background for all existing and future orders/,
  );
  await toggle.press("Space");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(changes).toEqual([]);

  await openPreferences();
  await expect(toggle).not.toBeChecked();
  await toggle.press("Space");
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(register).toContainText("Ready to post");
  records[0].status = "posted";
  // Losing posting permission must not prevent the operator from opting out.
  store.can_post = false;
  // The visible register refreshes every 30 seconds without a manual sync.
  await expect(register).not.toContainText("Ready to post", {
    timeout: 35_000,
  });
  for (const state of [
    "Posted",
    "Needs review",
    "Excluded",
    "Awaiting payment",
  ])
    await expect(register).toContainText(state);
  const status = await openConnectionStatus(page);
  await expect(status.value(label)).toHaveText("Enabled");
  await status.close();

  await openPreferences();
  await expect(toggle).toBeChecked();
  await toggle.press("Space");
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(register).toContainText("Posted");
  expect(changes).toEqual([true, false]);
});

/** Saves product and customer preferences independently without publishing inventory or changing the start date. */
test("WooCommerce Product Tracking and Customer Tracking are opt-in per connection", async ({
  page,
}) => {
  const store = {
    id: 1,
    configured: true,
    status: "connected",
    store_url: "https://shop.example.com",
    name: "WooCommerce",
    transaction_start_date: "2025-10-01",
    product_tracking_enabled: false,
    customer_tracking_enabled: false,
    stock_sync_enabled: false,
    version: 1,
  };
  const expected = {
    product_tracking_enabled: false,
    customer_tracking_enabled: false,
  };
  await page.route(
    "**/api/sales-channels/woocommerce?channel_id=1",
    /**
     * Restore the saved preferences each time the dialog opens.
     */
    (route) => route.fulfill({ json: store }),
  );
  await page.route(
    "**/api/sales-channels/woocommerce/preferences",
    /**
     * Require the reviewed version and keep unrelated settings unchanged.
     */
    (route) => {
      const body = route.request().postDataJSON();
      expect(body).toEqual({
        channel_id: 1,
        version: store.version,
        transaction_start_date: store.transaction_start_date,
        auto_post_enabled: false,
        ...expected,
        stock_sync_enabled: false,
      });
      store.product_tracking_enabled = body.product_tracking_enabled;
      store.customer_tracking_enabled = body.customer_tracking_enabled;
      store.version++;
      return route.fulfill({ json: store });
    },
  );
  await page.goto("/sales-channels/connectors");
  const dialog = page.getByRole("dialog", { name: "Connector Preferences" });
  const products = dialog.getByRole("switch", { name: "Product Tracking" });
  const customers = dialog.getByRole("switch", { name: "Customer Tracking" });
  const save = dialog.getByRole("button", { name: "Save" });
  for (const tracking of [customers, products, customers, products]) {
    await page.getByTestId("connector-actions-1").click();
    await page.getByRole("menuitem", { name: "Connector Preferences" }).click();
    await expect(products).toBeChecked({
      checked: store.product_tracking_enabled,
    });
    await expect(customers).toBeChecked({
      checked: store.customer_tracking_enabled,
    });
    await expect(products).toHaveAccessibleDescription(
      "Link WooCommerce products to invoice lines and create new products as inventory items",
    );
    await expect(customers).toHaveAccessibleDescription(
      "Save WooCommerce customers info into Bigcapital",
    );
    await expect(save).toBeDisabled();
    await tracking.press("Space");
    if (tracking === products)
      expected.product_tracking_enabled = !store.product_tracking_enabled;
    else expected.customer_tracking_enabled = !store.customer_tracking_enabled;
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await save.click();
    await expect(dialog).toBeHidden();
    expect(store).toMatchObject(expected);
  }
});

/** Prevents enabling imports without creation access while keeping the other settings usable. */
test("WooCommerce tracking and automatic posting require creation permissions", async ({
  page,
}) => {
  await page.route(
    "**/api/dashboard/boot",
    /**
     * Allow connector settings without granting permission to create items or customers.
     */
    (route) =>
      route.fulfill({
        json: {
          abilities: [{ action: "Mutate", subject: "Preferences" }],
          features: [{ name: "woocommerce", is_accessible: true }],
        },
      }),
  );
  await page.route(
    "**/api/sales-channels/woocommerce?channel_id=1",
    /**
     * Return a connected store with all preferences disabled.
     */
    (route) =>
      route.fulfill({
        json: {
          id: 1,
          configured: true,
          status: "connected",
          can_post: false,
          auto_post_enabled: false,
          product_tracking_enabled: false,
          customer_tracking_enabled: false,
          stock_sync_enabled: false,
          version: 1,
        },
      }),
  );
  await page.goto("/sales-channels/connectors");
  await page.getByTestId("connector-actions-1").click();
  await page.getByRole("menuitem", { name: "Connector Preferences" }).click();
  const posting = page.getByRole("switch", {
    name: "Post Transactions Automatically",
  });
  await expect(posting).toBeDisabled();
  await expect(posting).toHaveAccessibleDescription(
    /permission to create invoices and payments received/,
  );
  const tracking = page.getByRole("switch", { name: "Product Tracking" });
  await expect(tracking).toBeDisabled();
  await expect(tracking).toHaveAccessibleDescription(
    /permission to create items/,
  );
  const customers = page.getByRole("switch", { name: "Customer Tracking" });
  await expect(customers).toBeDisabled();
  await expect(customers).toHaveAccessibleDescription(
    /permission to create customers/,
  );
  await expect(
    page.getByRole("switch", { name: "Sync stock quantities" }),
  ).toBeEnabled();
});

/** Sends only saved preferences and lets a paused store opt out before resuming. */
test("WooCommerce stock sync is opt-in and can be disabled while paused", async ({
  page,
}) => {
  const store = {
    id: 1,
    configured: true,
    status: "connected",
    store_url: "https://shop.example.com",
    name: "My shop",
    stock_sync_enabled: false,
    version: 3,
  };
  const changes: boolean[] = [];
  await page.route(
    channelAndCommands,
    /**
     * Respond with each new connection version and verify the wire format.
     */
    async (route) => {
      const request = route.request();
      if (request.method() === "PUT") {
        expect(request.url()).toMatch(/\/preferences$/);
        const body = request.postDataJSON();
        expect(body).toEqual({
          channel_id: 1,
          version: store.version,
          auto_post_enabled: false,
          product_tracking_enabled: false,
          customer_tracking_enabled: false,
          stock_sync_enabled: !store.stock_sync_enabled,
        });
        changes.push(body.stock_sync_enabled);
        store.stock_sync_enabled = body.stock_sync_enabled;
        store.version++;
      } else if (request.method() === "POST") {
        expect(request.url()).toMatch(/\/status$/);
        expect(request.postDataJSON()).toEqual({
          channel_id: 1,
          version: store.version,
          status: "paused",
        });
        store.status = "paused";
        store.version++;
      }
      await route.fulfill({ json: store });
    },
  );
  await page.goto("/sales-channels");
  const menu = page.getByTestId("channel-settings");
  const dialog = page.getByRole("dialog", { name: "Connector Preferences" });
  const stock = dialog.getByRole("switch", { name: "Sync stock quantities" });
  const save = dialog.getByRole("button", { name: "Save" });
  const register = page.getByTestId("sales-channels");

  /**
   * Opens the same connector preferences menu for active and paused stores.
   */
  async function openPreferences() {
    await menu.click();
    await page.getByRole("menuitem", { name: "Connector Preferences" }).click();
    await expect(dialog).toBeVisible();
  }

  await openPreferences();
  await expect(stock).not.toBeChecked();
  await expect(dialog.getByLabel("Transaction Start Date")).toHaveValue("");
  await expect(dialog).toContainText("previous 24 hours");
  await expect(save).toBeDisabled();
  await expect(dialog).toContainText("from Bigcapital to WooCommerce");
  await expect(dialog).toContainText(
    "by SKU first, then by unique product name",
  );
  await stock.press("Space");
  await expect(dialog).toContainText("replaces WooCommerce quantities");
  await dialog.getByRole("switch", { name: "Product Tracking" }).press("Space");
  await expect(dialog).toContainText("New inventory items start at zero");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(changes).toEqual([]);

  await openPreferences();
  await expect(stock).not.toBeChecked();
  await dialog.getByText("Sync stock quantities", { exact: true }).click();
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(register).not.toContainText(/stock sync|every 15 minutes/i);
  const active = await openConnectionStatus(page);
  await expect(active.value("Stock sync")).toHaveText("Enabled");
  await expect(active.value("Automatic sync")).toHaveText("Every 15 minutes");
  await active.close();
  await menu.click();
  await page.getByRole("menuitem", { name: "Pause connection" }).click();
  const paused = await openConnectionStatus(page, "Paused");
  await expect(paused.value("Automatic sync")).toHaveText("Paused");
  await expect(paused.value("Stock sync")).toHaveText("Enabled");
  await paused.close();

  await openPreferences();
  await expect(dialog).toContainText("until you resume");
  await expect(stock).toBeChecked();
  await stock.press("Space");
  await save.click();
  await expect(dialog).toBeHidden();
  await openPreferences();
  await expect(stock).not.toBeChecked();
  expect(changes).toEqual([true, false]);
});

/** Changes only the saved start date and validates dates before the next one-click sync. */
test("WooCommerce saves a transaction start date independently of stock sync", async ({
  page,
}) => {
  const store = {
    id: 1,
    configured: true,
    status: "connected",
    store_url: "https://shop.example.com",
    name: "My shop",
    product_tracking_enabled: true,
    customer_tracking_enabled: true,
    stock_sync_enabled: true,
    transaction_start_date: "2025-10-01",
    version: 4,
  };
  await page.route(
    channelAndCommands,
    /**
     * Check that the calendar day is preserved even for browsers west of UTC.
     */
    async (route) => {
      const request = route.request();
      if (request.method() !== "GET") {
        expect(request.method()).toBe("PUT");
        expect(request.url()).toMatch(/\/preferences$/);
        expect(request.postDataJSON()).toEqual({
          channel_id: 1,
          version: 4,
          auto_post_enabled: false,
          product_tracking_enabled: true,
          customer_tracking_enabled: true,
          stock_sync_enabled: true,
          transaction_start_date: "2024-02-29",
        });
        store.transaction_start_date = "2024-02-29";
        store.version++;
      }
      await route.fulfill({ json: store });
    },
  );
  await page.goto("/sales-channels");
  const register = page.getByTestId("sales-channels");
  await expect(register).toContainText("earlier Transaction Start Date");
  await register.getByRole("button", { name: "Connector Preferences" }).click();
  const dialog = page.getByRole("dialog", { name: "Connector Preferences" });
  const start = dialog.getByLabel("Transaction Start Date");
  const save = dialog.getByRole("button", { name: "Save" });
  await expect(start).toHaveValue("2025-10-01");
  await expect(save).toBeDisabled();
  for (const invalid of ["", "1969-12-31", "2999-01-01"]) {
    await start.fill(invalid);
    await expect(save).toBeDisabled();
  }
  await start.fill("2024-02-29");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(register).not.toContainText(
    /product tracking|customer tracking|stock sync|every 15 minutes/i,
  );
  const status = await openConnectionStatus(page);
  const date = status.value("Transaction Start Date").locator("time");
  await expect(date).toHaveAttribute("datetime", "2024-02-29");
  await expect(date).toContainText("29");
  await expect(status.value("Last sync")).toHaveText("No sync yet");
  await expect(status.value("Product Tracking")).toHaveText("Enabled");
  await expect(status.value("Customer Tracking")).toHaveText("Enabled");
  await expect(status.value("Stock sync")).toHaveText("Enabled");
  await status.close();
  await page.getByTestId("channel-settings").click();
  await page.getByRole("menuitem", { name: "Connector Preferences" }).click();
  await expect(start).toHaveValue("2024-02-29");
  await expect(
    dialog.getByRole("switch", { name: "Sync stock quantities" }),
  ).toBeChecked();
  await expect(
    dialog.getByRole("switch", { name: "Product Tracking" }),
  ).toBeChecked();
  await expect(
    dialog.getByRole("switch", { name: "Customer Tracking" }),
  ).toBeChecked();
  await expect(save).toBeDisabled();
});

for (const scenario of [
  "approval",
  "approval without webhooks",
  "cancellation",
]) {
  /** Exercises the round trip through a simulated store in the same browser tab. */
  test(`WooCommerce returns after ${scenario}`, async ({ page }) => {
    const approved = scenario !== "cancellation";
    const webhooks = scenario === "approval";
    const flowId = "a".repeat(64);
    const verifier = "b".repeat(64);
    const storeUrl = "https://shop.example.com";
    const result = approved ? "1" : "0";
    const returnPath = `/sales-channels?woocommerce=return&success=${result}&user_id=${flowId}&source=shop#orders`;
    const state = {
      configured: true,
      authorization_available: true,
      status: "disconnected",
      currency: "LYD",
      can_post: true,
      version: 0,
      name: "",
      store_url: "",
    };
    let finishes = 0;
    await page.route(
      "**/api/sales-channels/woocommerce/connections",
      /**
       * Keep the original store first to verify that approval selects the new ID.
       */
      (route) =>
        route.fulfill({
          json: {
            configured: true,
            authorization_available: true,
            connections: [
              {
                id: 1,
                name: "Original",
                store_url: "https://original.example.com",
                status: "connected",
                version: 1,
              },
              ...(state.version ? [state] : []),
            ],
          },
        }),
    );
    await page.route(
      "**/api/sales-channels/woocommerce?channel_id=1",
      /**
       * Keep the old connection available after cancellation.
       */
      (route) =>
        route.fulfill({
          json: {
            ...state,
            id: 1,
            version: 1,
            status: "connected",
            name: "Original",
            store_url: "https://original.example.com",
          },
        }),
    );
    await page.route(
      "**/api/sales-channels/woocommerce?channel_id=2",
      /**
       * Supplies the current connection on both visits to the app.
       */
      (route) => route.fulfill({ json: state }),
    );
    await page.route(
      "**/api/sales-channels/woocommerce/authorize",
      /**
       * Starts approval for order reads and webhooks using only the store identity.
       */
      async (route) => {
        expect(route.request().method()).toBe("POST");
        expect(route.request().postDataJSON()).toEqual({
          store_url: storeUrl,
          name: "WooCommerce",
          version: 0,
        });
        await route.fulfill({
          json: {
            authorization_url: authorizationUrl,
            flow_id: flowId,
            verifier,
          },
        });
      },
    );
    await page.route(
      "**/api/sales-channels/woocommerce/authorize/finish",
      /**
       * Verifies the same-tab secret and publishes the updated connection.
       */
      async (route) => {
        finishes++;
        expect(route.request().method()).toBe("POST");
        expect(route.request().postDataJSON()).toEqual({
          flow_id: flowId,
          verifier,
          approved,
        });
        if (approved) {
          Object.assign(state, {
            id: 2,
            status: "connected",
            webhooks_enabled: webhooks,
            name: "WooCommerce",
            store_url: storeUrl,
            version: 1,
          });
        }
        await route.fulfill({ json: state });
      },
    );
    await page.goto("/sales-channels/connectors");
    const origin = new URL(page.url()).origin;
    const returnUrl = encodeURIComponent(
      `${origin}/sales-channels?woocommerce=return`,
    );
    const authorizationUrl = `${storeUrl}/wc-auth/v1/authorize?scope=read_write&user_id=${flowId}&return_url=${returnUrl}`;
    await page.route(
      `${storeUrl}/**`,
      /**
       * Keeps the browser on the mocked store until it returns to Bigcapital.
       */
      (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<a href="${origin}${returnPath}">Return to Bigcapital</a>`,
        }),
    );
    const dialog = page.getByRole("dialog");
    const connect = page.getByTestId("channel-add");
    await connect.click();
    await expect(dialog).toContainText("Approve Read/Write access");
    await expect(dialog).toContainText("manage order webhooks");
    await expect(dialog.getByLabel(/Consumer (key|secret)/)).toHaveCount(0);
    await expect(page.getByTestId("channel-switch-method")).toHaveCount(0);
    await dialog.getByLabel("Store name").clear();
    await dialog.getByLabel("Store URL").fill(storeUrl);
    await dialog
      .getByRole("button", { name: "Continue to WooCommerce" })
      .click();
    await expect(page).toHaveURL(authorizationUrl);
    await page.getByRole("link", { name: "Return to Bigcapital" }).click();
    await expect(page).toHaveURL(
      `${origin}/sales-channels?source=shop${approved ? "&channelId=2" : ""}#orders`,
      {
        timeout: 30_000,
      },
    );
    await expect(
      page.getByText(
        approved ? "Store connected." : "WooCommerce approval cancelled.",
        { exact: false },
      ),
    ).toBeVisible();
    expect(finishes).toBe(1);
    if (approved) {
      await expect(page.getByTestId("channel-sync")).toBeVisible();
      const status = await openConnectionStatus(page);
      await expect(status.value("Order webhooks")).toHaveText(
        webhooks ? "Enabled" : "Disabled",
      );
      await expect(status.value("Automatic sync")).toHaveText(
        "Every 15 minutes",
      );
      await status.close();
      await page.getByTestId("channel-settings").click();
      await page.getByText("Reconnect store", { exact: true }).click();
      await expect(dialog.getByLabel("Store URL")).toHaveAttribute(
        "readonly",
        "",
      );
      await expect(dialog.getByLabel(/Consumer (key|secret)/)).toHaveCount(0);
    } else {
      await expect(page.getByTestId("channel-selector")).toContainText(
        "Original",
      );
    }
    await page.goto(returnPath);
    await expect(
      page.getByText("We couldn’t verify this WooCommerce approval.", {
        exact: false,
      }),
    ).toBeVisible();
    await expect(page).toHaveURL(
      `${origin}/sales-channels?source=shop#orders`,
      {
        timeout: 30_000,
      },
    );
    expect(finishes).toBe(1);
  });
}

/** Retains a working connection when WooCommerce cannot replace its existing webhooks. */
test("WooCommerce keeps the connected store when webhook replacement fails", async ({
  page,
}) => {
  const flowId = "a".repeat(64);
  await page.addInitScript(
    /**
     * Supply the verifier that the initiating tab kept before approval.
     */
    (id) => {
      sessionStorage.setItem(
        "bigcapital.woocommerce.authorization." + id,
        "b".repeat(64),
      );
    },
    flowId,
  );
  await page.route(
    "**/api/sales-channels/woocommerce?channel_id=1",
    /**
     * Supply the unchanged store state while the webhook registration is pending.
     */
    (route) =>
      route.fulfill({
        json: {
          id: 1,
          name: "WooCommerce",
          configured: true,
          authorization_available: true,
          status: "connected",
          store_url: "https://shop.example.com",
          webhooks_enabled: true,
          version: 1,
        },
      }),
  );
  await page.route(
    "**/api/sales-channels/woocommerce/authorize/finish",
    /**
     * Wait for user feedback before simulating an unavailable webhook endpoint.
     */
    async (route) => {
      await expect(
        page.getByText("Checking WooCommerce approval…"),
      ).toBeVisible();
      await route.fulfill({ status: 502, json: {} });
    },
  );
  await page.goto(
    `/sales-channels?woocommerce=return&success=1&user_id=${flowId}`,
  );
  await expect(
    page.getByText(/Couldn’t complete the connection/),
  ).toBeVisible();
  await expect(page.getByTestId("channel-sync")).toBeEnabled();
  const status = await openConnectionStatus(page);
  await expect(status.value("Order webhooks")).toHaveText("Enabled");
});

/**
 * Create multiple pages of orders for register filtering and selection.
 */
function registerOrders(length = 26) {
  return Array.from(
    { length },
    /**
     * Fill the register with enough orders to reach the next page.
     */
    (_, index) => ({
      id: index + 1,
      order_id: String(index + 1),
      number: "A" + (index + 1),
      date: "2026-02-15",
      status: "waiting",
      source_status: "processing",
      currency: "USD",
      total: 10,
      tax: 1,
      refund_total: 0,
      method: "woocommerce_payments",
      transaction_id: "txn_" + (index + 1),
      issues: [],
      lines: [],
      revision: (index + 1).toString(16).padStart(64, "0"),
    }),
  );
}

/** Undo a sale and its linked refunds from one confirmation without moving money. */
test("undo a WooCommerce posting with credit notes and refund payments", async ({
  page,
}) => {
  const [record] = registerOrders(1);
  const refunds = [
    { id: "18", date: record.date, amount: 4, paid: true },
    { id: "19", date: record.date, amount: 6, paid: false },
  ];
  const order = { ...record, source_status: "refunded", refund_total: 10 };
  const posted = {
    ...order,
    status: "posted",
    can_undo: true,
    invoice_id: 21,
    payment_id: 22,
    refunds: [
      { ...refunds[0], credit_note_id: 31, refund_payment_id: 41 },
      { ...refunds[1], credit_note_id: 32 },
    ],
  };
  const store = {
    id: 1,
    configured: true,
    status: "connected",
    name: "North Shop",
    store_url: "https://shop.example.com",
    auto_post_enabled: true,
    version: 1,
  };
  const requests: unknown[] = [];
  const excluded = {
    ...order,
    status: "excluded",
    revision: "a".repeat(64),
    refunds,
  };
  let current: typeof posted | typeof excluded = posted;
  await page.route(
    "**/api/sales-channels/woocommerce?channel_id=1",
    /** Keep the connector settings independent of the posting revision. */
    (route) => route.fulfill({ json: store }),
  );
  await page.route(
    recordsUrl,
    /**
     * Preserve the WooCommerce refunds when only their Bigcapital documents are removed.
     */
    (route) => fulfillOrderPage(route, [current]),
  );
  await page.route(
    "**/api/sales-channels/woocommerce/records/1/action",
    /**
     * Return a fresh revision for each confirmed change.
     */
    (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      current =
        body.action === "undo"
          ? excluded
          : { ...excluded, status: "ready", revision: "b".repeat(64) };
      return route.fulfill({ json: store });
    },
  );

  await page.goto("/sales-channels");
  const row = page.getByTestId("channel-order-1");
  await expect(row).toBeVisible({ timeout: 30_000 });
  const status = page.getByRole("combobox", { name: "Status" });
  await status.click();
  await page.getByRole("option", { name: "Posted", exact: true }).click();
  const warning = page.getByRole("alertdialog");
  const dialog = page.getByRole("dialog");
  const undo = { name: "Undo posting", exact: true };
  await page.getByRole("button", { name: "Actions for order #A1" }).click();
  await page.getByRole("menuitem", undo).click();
  await expect(warning).toContainText("order #A1 from North Shop");
  await expect(warning).toContainText("invoice and payment for USD 10.00");
  await expect(warning).toContainText("2 credit notes and 1 refund payment");
  await expect(warning).toContainText("No money moves.");
  await expect(warning).toContainText("may sync to connected stores");
  await warning.getByRole("button", { name: "Cancel" }).click();
  await expect(warning).toHaveCount(0);
  await row.click();
  await dialog.getByRole("button", undo).click();
  await expect(warning).toContainText("stay Excluded");
  expect(requests).toEqual([]);
  await warning.getByRole("button", undo).click();
  await expect(warning).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await expect(
    page.getByText("Posting undone. Order #A1 moved to Excluded."),
  ).toBeVisible();
  expect(requests).toEqual([
    {
      channel_id: 1,
      revision: posted.revision,
      action: "undo",
      confirmed: true,
    },
  ]);
  await page.getByRole("button", { name: "View excluded orders" }).click();
  await expect(status).toHaveText("Excluded");
  await row.click();
  await expect(dialog).toContainText("Refund #18");
  await expect(dialog).toContainText(
    "Restoring this order may post it immediately",
  );
  await expect(
    dialog.getByRole("button", {
      name: /^View (invoice|payment|credit note|refund payment)$/,
    }),
  ).toHaveCount(0);
  await expect(dialog.getByRole("button", undo)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Restore order" }).click();
  await expect(dialog).toHaveCount(0);
  expect(requests[1]).toEqual({
    channel_id: 1,
    revision: excluded.revision,
    action: "restore",
    confirmed: false,
  });
});

/** Guard missing permissions and refresh after a stale undo confirmation. */
test("WooCommerce undo respects access and refreshes a changed posting", async ({
  page,
}) => {
  const [first, second] = registerOrders(2);
  const restricted = {
    ...first,
    status: "posted",
    invoice_id: 4,
    payment_id: 5,
  };
  const posted = { ...second, status: "posted", invoice_id: 6, payment_id: 7 };
  const reason = "Unmatch the bank transaction before undoing this posting.";
  let attempts = 0;
  await page.route(
    "**/api/sales-channels/woocommerce?channel_id=1",
    /** Load the store independently of the failed confirmation. */
    (route) =>
      route.fulfill({
        json: {
          id: 1,
          configured: true,
          status: "connected",
          name: "WooCommerce",
          store_url: "https://shop.example.com",
          version: 1,
        },
      }),
  );
  await page.route(
    recordsUrl,
    /**
     * The refresh reports the new dependency from another operator.
     */
    (route) => {
      const reviewed = attempts
        ? { ...posted, can_undo: false, undo_blocked_reason: reason }
        : { ...posted, can_undo: true };
      return fulfillOrderPage(route, [restricted, reviewed]);
    },
  );
  await page.route(
    "**/api/sales-channels/woocommerce/records/2/action",
    /**
     * Reject the request without changing the sale or retrying the command.
     */
    (route) => {
      attempts++;
      return route.fulfill({
        status: 409,
        json: { message: "The posting has changed." },
      });
    },
  );
  await page.goto("/sales-channels");
  const undo = { name: "Undo posting", exact: true };
  const dialog = page.getByRole("dialog");
  await page.getByTestId("channel-order-1").click();
  await expect(dialog).toContainText("View payment");
  await expect(dialog.getByRole("button", undo)).toHaveCount(0);
  await dialog.getByText("Close", { exact: true }).click();
  await page.getByRole("button", { name: "Actions for order #A2" }).click();
  await page.getByRole("menuitem", undo).click();
  const warning = page.getByRole("alertdialog");
  await expect(warning).toContainText("order #A2 from WooCommerce");
  await expect(warning).not.toContainText("credit note");
  const refresh = page.waitForResponse(recordsUrl);
  await warning.getByRole("button", undo).click();
  await expect(page.getByText("The posting has changed.")).toBeVisible();
  await expect(warning).toHaveCount(0);
  await refresh;
  await page.getByRole("button", { name: "Actions for order #A2" }).click();
  await expect(page.getByRole("menuitem", undo)).toBeDisabled();
  await page.getByRole("menuitem", { name: "View details" }).click();
  await expect(dialog).toContainText(reason);
  await expect(dialog.getByRole("button", undo)).toBeDisabled();
  await expect(dialog).toContainText("View invoice");
  expect(attempts).toBe(1);
});

/** Keep bulk decisions limited to checked, unposted orders and their reviewed revisions. */
test("exclude and unexclude selected WooCommerce orders", async ({ page }) => {
  const records = registerOrders(102);
  for (const order of records.slice(0, 26))
    order.transaction_id = "batch_" + order.id;
  records[0].status = "review";
  records[1].status = "posted";
  records[2].status = "excluded";
  const store = {
    id: 1,
    configured: true,
    status: "connected",
    name: "WooCommerce",
    store_url: "https://shop.example.com",
    currency: "USD",
    version: 1,
  };
  const requests: unknown[] = [];
  await page.route(
    "**/api/sales-channels/woocommerce?channel_id=1",
    /** Return the selected store's settings. */
    (route) => route.fulfill({ json: store }),
  );
  await page.route(
    recordsUrl,
    /**
     * Return a register with both active and excluded orders.
     */
    (route) => fulfillOrderPage(route, records),
  );
  await page.route(
    "**/api/sales-channels/woocommerce/records/bulk-action",
    /**
     * Apply each batch and issue a new revision for the next decision.
     */
    (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      for (const { id } of body.records) {
        const order = records[id - 1];
        order.status = body.action === "exclude" ? "excluded" : "waiting";
        order.revision = "a".repeat(64);
      }
      return route.fulfill({ json: store });
    },
  );
  await page.goto("/sales-channels");
  const bar = page.locator(".dashboard__actions-bar--sales-channels");
  const register = page.getByTestId("sales-channels");
  const selectAll = register.getByLabel("Select all rows");
  /**
   * The built-in checkboxes use the row's position on the visible page.
   */
  function checkbox(position: number) {
    return register.getByLabel("Select row " + position, { exact: true });
  }
  await expect(checkbox(2)).toBeDisabled({ timeout: 30_000 });
  await register.locator(".bp6-table-row-selection-header-cell label").click();
  await expect(
    page.getByText("Select up to 100 orders at a time."),
  ).toBeVisible();
  await expect(selectAll).not.toBeChecked();
  await expect(
    bar.getByRole("button", { name: "Clear selection" }),
  ).toHaveCount(0);
  expect(requests).toHaveLength(0);

  // Select all eligible orders across both pages of the filtered register.
  await bar.getByRole("button", { name: "Search...", exact: true }).click();
  const filtered = page.waitForResponse(
    /** Wait for the server-side filter before selecting all matching rows. */
    (response) =>
      recordsUrl.test(response.url()) &&
      new URL(response.url()).searchParams.get("search") === "batch_",
  );
  await page.getByRole("searchbox", { name: "Search..." }).fill("batch_");
  await page.keyboard.press("Escape");
  await filtered;
  await expect(selectAll).toBeEnabled();
  await selectAll.press("Space");
  await expect(selectAll).toBeChecked();
  await expect(checkbox(2)).not.toBeChecked();
  await expect(
    bar.getByRole("button", { name: "Exclude (24)", exact: true }),
  ).toBeVisible();
  await expect(
    bar.getByRole("button", { name: "Unexclude (1)" }),
  ).toBeVisible();
  await bar.getByRole("button", { name: "Clear selection" }).click();
  await expect(checkbox(1)).not.toBeChecked();
  await register.locator(".bp6-table-row-selection-cell label").first().click();
  await expect(selectAll).toHaveJSProperty("indeterminate", true);
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByTestId("channel-order-26")).toBeVisible();
  await checkbox(1).press("Space");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const selected = [1, 26].map(
    /**
     * Expect the exact pair of identifiers and revisions from the register.
     */
    (id) => ({ id, revision: records[id - 1].revision }),
  );
  await bar.getByRole("button", { name: "Exclude (2)", exact: true }).click();
  await expect(page.getByText("2 orders excluded.")).toBeVisible();
  expect(requests).toEqual([
    { channel_id: 1, action: "exclude", records: selected },
  ]);
  await expect(
    bar.getByRole("button", { name: "Clear selection" }),
  ).toHaveCount(0);

  const status = bar.getByRole("combobox", { name: "Status" });
  await status.click();
  await page.getByRole("option", { name: "Excluded", exact: true }).click();
  await expect(page.getByTestId("channel-order-3")).toBeVisible();
  await selectAll.press("Space");
  await checkbox(2).press("Space");
  await bar.getByRole("button", { name: "Unexclude (2)" }).click();
  await expect(page.getByText("2 orders restored.")).toBeVisible();
  expect(requests[1]).toEqual({
    channel_id: 1,
    action: "restore",
    records: [
      { id: 1, revision: "a".repeat(64) },
      { id: 26, revision: "a".repeat(64) },
    ],
  });
  await expect(page.getByTestId("channel-order-1")).toHaveCount(0);
  await expect(page.getByTestId("channel-order-3")).toBeVisible();
  await checkbox(1).press("Space");
  await status.click();
  await page.getByRole("option", { name: "All statuses", exact: true }).click();
  await expect(checkbox(3)).not.toBeChecked();
  await checkbox(1).press("Space");
  await checkbox(3).press("Space");
  await page.route(
    "**/api/sales-channels/woocommerce/records/bulk-action",
    /**
     * Another user posts the selected order before the bulk request arrives.
     */
    (route) => {
      expect(route.request().postDataJSON()).toEqual({
        channel_id: 1,
        action: "exclude",
        records: [{ id: 1, revision: "a".repeat(64) }],
      });
      records[0].status = "posted";
      return route.fulfill({
        status: 409,
        json: { message: "The selected orders have changed." },
      });
    },
  );
  await bar.getByRole("button", { name: "Exclude (1)", exact: true }).click();
  await expect(checkbox(1)).toBeDisabled();
  await expect(checkbox(3)).not.toBeChecked();
});

/** Keeps the sales channel toolbar and order rows in sync across all pages. */
test("filter, refresh and sort WooCommerce orders across pages", async ({
  page,
}) => {
  const records = registerOrders();
  Object.assign(records[0], {
    status: "review",
    issues: ["Select a clearing account."],
  });
  Object.assign(records[25], {
    status: "posted",
    refund_total: 3,
    issues: ["A refund needs review."],
  });
  const queries: Record<string, string>[] = [];
  let settingsReads = 0;
  await page.route(
    "**/api/sales-channels/woocommerce?channel_id=1",
    /** Count settings reads separately from page navigation. */
    (route) => {
      settingsReads++;
      return route.fulfill({
        json: {
          id: 1,
          configured: true,
          status: "connected",
          name: "WooCommerce",
          store_url: "https://shop.example.com",
          currency: "USD",
          version: 1,
        },
      });
    },
  );
  await page.route(
    recordsUrl,
    /**
     * Return the saved orders without contacting WooCommerce.
     */
    (route) => {
      queries.push(
        Object.fromEntries(new URL(route.request().url()).searchParams),
      );
      return fulfillOrderPage(route, records);
    },
  );

  await page.goto("/sales-channels");
  const bar = page.locator(".dashboard__actions-bar--sales-channels");
  const searchButton = bar.getByRole("button", {
    name: "Search...",
    exact: true,
  });
  const search = page.getByRole("searchbox", {
    name: "Search...",
    exact: true,
  });
  const status = bar.getByRole("combobox", { name: "Status" });
  const register = page.getByTestId("sales-channels");
  const first = page.getByTestId("channel-order-1");
  const last = page.getByTestId("channel-order-26");
  await expect(first).toBeVisible({ timeout: 30_000 });
  expect(queries[0]).toMatchObject({
    channel_id: "1",
    page: "1",
    page_size: "25",
  });
  await expect(
    register.getByRole("heading", { name: "Orders", exact: true }),
  ).toHaveCount(0);
  await expect(register).not.toContainText("26 orders · 2 need review");
  await expect(register).not.toContainText("USD 260.00");
  const updatedAmount = register.getByText("USD 12.00", { exact: true });
  await expect(updatedAmount).toHaveCount(0);
  records[0].total = 12;
  await bar.getByRole("button", { name: "Refresh" }).click();
  await expect(updatedAmount).toBeVisible();
  const readsBeforePaging = settingsReads;

  await page.getByRole("button", { name: "Next page" }).click();
  await expect(first).toBeHidden();
  await expect(last).toBeVisible();
  expect(queries.at(-1)).toMatchObject({
    channel_id: "1",
    page: "2",
    page_size: "25",
  });
  expect(settingsReads).toBe(readsBeforePaging);
  await expect(status).toHaveText("All statuses");
  const statusList = page.getByRole("listbox", { name: "Status" });
  await bar.getByTestId("channel-sync").focus();
  await page.keyboard.press("Tab");
  await expect(status.getByRole("button")).toBeFocused();
  await status.getByRole("button").press("ArrowDown");
  await expect(statusList).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(statusList).toBeHidden();
  await status.click();
  await page.getByRole("option", { name: "Needs review", exact: true }).click();
  await expect(status).toHaveText("Needs review");
  await expect(first).toBeVisible();
  await expect(last).toBeVisible();
  expect(queries.at(-1)).toMatchObject({ page: "1", status: "review" });
  await expect(page.getByTestId("channel-order-2")).toBeHidden();
  await expect(
    searchButton.locator('[data-icon="magnifying-glass"]'),
  ).toBeVisible();
  await expect(search).toBeHidden();
  await searchButton.click();
  await expect(search).toBeFocused();
  await search.fill("refund");
  await expect(first).toBeHidden();
  await expect(last).toBeVisible();
  expect(queries.at(-1)).toMatchObject({ search: "refund", status: "review" });
  await page.keyboard.press("Escape");
  await expect(search).toBeHidden();
  await searchButton.click();
  await expect(search).toHaveValue("refund");
  await search.fill("unmatched");
  await expect(page.getByText("No matching orders.")).toBeVisible();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(first).toBeVisible();
  await expect(last).toBeVisible();
  await page.keyboard.press("Escape");
  await status.click();
  await page.getByRole("option", { name: "All statuses", exact: true }).click();
  await expect(status).toHaveText("All statuses");
  await expect(first).toBeVisible();
  await expect(last).toBeHidden();

  const refunds = page
    .locator(".bp6-table-column-header-cell")
    .filter({ hasText: "Refunds" });
  await refunds.hover();
  await refunds.locator(".bp6-table-th-menu").click();
  await page.getByText("Sort Desc", { exact: true }).click();
  await expect(last).toBeVisible();
  expect(queries.at(-1)).toMatchObject({
    sort_by: "refundTotal",
    sort_order: "desc",
  });
  const actions = page.getByRole("button", { name: "Actions for order #A26" });
  await expect(actions.locator('[data-icon="dots-three"]')).toBeVisible();
  const details = page.getByRole("menuitem", { name: "View details" });
  await actions.press("Enter");
  await expect(details.locator('[data-icon="file-lines"]')).toBeVisible();
  // Blueprint moves focus into the overlay on the next animation frame.
  await expect(
    page.locator(".bp6-overlay:focus-within").filter({ has: details }),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await actions.click();
  await details.click();
  await expect(page.getByRole("dialog")).toContainText("Order #A26");
});

/** Exercises the SDK casing, one-click sync, approval and refund safeguards without a live store. */
test("review WooCommerce sales and approve eligible WooPayments and cash orders", async ({
  page,
}) => {
  await page.route(
    "**/api/organization/current",
    /**
     * Choose a day-first organization format without changing the test workspace.
     */
    async (route) => {
      const response = await route.fetch();
      const organization = await response.json();
      await route.fulfill({
        response,
        json: {
          ...organization,
          metadata: { ...organization.metadata, date_format: "DD/MM/YY" },
        },
      });
    },
  );
  await page.route(
    "**/api/branches",
    /**
     * Supplies the branch for the imported sale.
     */
    (route) => route.fulfill({ json: [{ id: 11, name: "Main" }] }),
  );
  await page.route(
    "**/api/tax-rates",
    /**
     * Supplies one active non-compound tax rate.
     */
    (route) =>
      route.fulfill({
        json: [{ id: 12, name: "VAT", active: true, rate: 20 }],
      }),
  );
  const customer = {
    id: 24,
    display_name: "Store sales",
    active: true,
    currency_code: "LYD",
  };
  const sales = {
    id: 31,
    name: "Online sales",
    account_type: "income",
    active: true,
    currency_code: "LYD",
  };
  const defaultCustomer = {
    ...customer,
    id: 26,
    display_name: "WooCommerce Customers",
  };
  const defaults = [
    { ...sales, id: 34, name: "WooCommerce Sales Income" },
    { ...sales, id: 35, name: "WooCommerce Shipping Income" },
    { ...sales, id: 36, name: "WooCommerce Fee Income" },
  ];
  const bank = { ...sales, id: 32, name: "Woo clearing", account_type: "bank" };
  const cash = {
    ...sales,
    id: 33,
    name: "Delivery till",
    account_type: "cash",
  };
  await page.route(
    /\/api\/customers(?:\?|$)/,
    /**
     * Supplies a custom customer alongside the one created during connection.
     */
    (route) => route.fulfill({ json: { data: [customer, defaultCustomer] } }),
  );
  await page.route(
    /\/api\/customers\/24$/,
    /**
     * Loads the customer on the approval dialog.
     */
    (route) => route.fulfill({ json: customer }),
  );
  await page.route(
    /\/api\/customers\/25$/,
    /**
     * Loads the tracked customer for the delivery order.
     */
    (route) => route.fulfill({ json: { id: 25, display_name: "Maya Saleh" } }),
  );
  await page.route(
    /\/api\/accounts(?:\?|$)/,
    /**
     * Separates income, cash and bank accounts by type.
     */
    (route) => route.fulfill({ json: [sales, bank, cash, ...defaults] }),
  );
  const order = {
    id: 1,
    order_id: "41",
    number: "A41",
    source_status: "processing",
    status: "review",
    date: "2026-02-15",
    currency: "LYD",
    total: 120.006,
    tax: 20.001,
    refund_total: 0,
    method: "woocommerce_payments",
    transaction_id: "txn_41",
    revision: "1".repeat(64),
    issues: ["Select a clearing account."],
    lines: [
      {
        kind: "product",
        description: "Workshop",
        quantity: 2,
        amount: 100.005,
        tax: 20.001,
        rate_id: "23",
      },
    ],
  };
  const changed = {
    ...order,
    id: 2,
    order_id: "42",
    number: "A42",
    transaction_id: "txn_42",
    status: "posted",
    invoice_id: 51,
    payment_id: 61,
    refund_total: 30.001,
    issues: ["A refund needs review."],
  };
  const delivery = {
    ...order,
    id: 8,
    customer_id: 25,
    order_id: "48",
    number: "A48",
    source_status: "completed",
    method: "cod",
    transaction_id: "",
  };
  const foreign = [
    { currency: "JPY", total: 120 },
    { currency: "USD", total: 120 },
    { currency: "IQD", total: 120 },
    { currency: "CLF", total: 120.0001 },
    { currency: "JPY", total: 0.00000001 },
  ].map(
    /**
     * Keeps foreign orders visible for review in their own currency.
     */
    (amounts, index) => ({
      ...order,
      ...amounts,
      id: index + 3,
      order_id: String(index + 43),
      number: "A" + (index + 43),
      transaction_id: "txn_" + (index + 43),
      tax: 0,
      lines: [],
      issues: ["The order currency differs from the base currency."],
    }),
  );
  const state = {
    id: 1,
    configured: true,
    authorization_available: true,
    webhooks_enabled: true,
    orders_changed: true,
    customer_tracking_enabled: true,
    transaction_start_date: "2025-10-01",
    status: "connected",
    currency: "LYD",
    can_post: true,
    version: 1,
    name: "WooCommerce",
    store_url: "https://shop.example.com",
    mappings: {
      version: 1,
      customer_id: defaultCustomer.id,
      sales_account_id: defaults[0].id,
      shipping_account_id: defaults[1].id,
      fee_account_id: defaults[2].id,
      gateways: [],
      taxes: [],
      confirm_non_inventory: false,
    },
  };
  let syncs = 0;
  let posts = 0;
  let records: (typeof order)[] = [];
  await page.route(
    recordsUrl,
    /** Refresh the register from the orders last synchronized for this store. */
    (route) => fulfillOrderPage(route, records),
  );
  await page.route(
    "**/api/sales-channels/woocommerce/mapping-options?channel_id=1",
    /** Include mapping choices discovered outside the currently visible orders. */
    (route) =>
      route.fulfill({
        json: {
          methods: [order.method, delivery.method, "bank_transfer"],
          rate_ids: ["23", "24"],
        },
      }),
  );
  await page.route(
    channelAndCommands,
    /**
     * Updates the register for each supported action and validates every request body.
     */
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(
        "/api/sales-channels/woocommerce",
        "",
      );
      const body = request.postDataJSON();
      switch (request.method() + path) {
        case "GET":
          break;
        case "POST/sync":
          expect(body).toEqual({ channel_id: 1 });
          syncs++;
          state.orders_changed = false;
          records = [order, changed, delivery, ...foreign];
          break;
        case "PUT/mappings":
          expect(body).toMatchObject({
            channel_id: 1,
            version: 1,
            customer_id: 24,
            branch_id: 11,
            sales_account_id: 31,
            shipping_account_id: 31,
            fee_account_id: 31,
            confirm_non_inventory: true,
            gateways: [
              { method: order.method, clearing_account_id: 32 },
              { method: "cod", clearing_account_id: 33 },
            ],
            taxes: [{ rate_id: "23", tax_rate_id: 12 }],
          });
          Object.assign(state, { version: 2, mappings: body });
          Object.assign(order, {
            status: "ready",
            issues: [],
            revision: "2".repeat(64),
          });
          Object.assign(delivery, {
            status: "ready",
            issues: [],
            revision: "3".repeat(64),
          });
          break;
        case "POST/records/8/action":
          expect(body).toEqual({
            channel_id: 1,
            action: "post",
            revision: delivery.revision,
            confirmed: true,
          });
          posts++;
          Object.assign(delivery, {
            status: "posted",
            invoice_id: 53,
            payment_id: 63,
          });
          break;
        case "POST/records/1/action":
          if (body.action === "exclude" || body.action === "restore") {
            expect(body.confirmed).toBe(false);
            expect(body.revision).toBe(order.revision);
            const exclude = body.action === "exclude";
            order.status = exclude ? "excluded" : "review";
            order.revision = (exclude ? "a" : "b").repeat(64);
            break;
          }
          expect(body).toEqual({
            channel_id: 1,
            action: "post",
            revision: "2".repeat(64),
            confirmed: true,
          });
          posts++;
          Object.assign(order, {
            status: "posted",
            invoice_id: 52,
            payment_id: 62,
          });
          break;
        case "POST/status":
          expect(body.version).toBe(state.version);
          state.status = body.status;
          state.version++;
          break;
        default:
          throw new Error("Unexpected sales channel action " + path);
      }
      await route.fulfill({ json: state });
    },
  );

  await page.goto("/sales-channels");
  const dialog = page.getByRole("dialog");
  const save = page.getByTestId("channel-submit");
  const register = page.getByTestId("sales-channels");
  const bar = page.locator(".dashboard__actions-bar--sales-channels");
  await expect(register).toBeVisible({ timeout: 30_000 });
  await expect(register).toContainText("Sync pending");
  await expect(register).not.toContainText(/order webhooks|customer tracking/i);
  const pending = await openConnectionStatus(page);
  await expect(pending.dialog).toContainText("Sync pending");
  await expect(pending.value("Customer Tracking")).toHaveText("Enabled");
  await pending.close();
  const syncOrders = bar.getByTestId("channel-sync");
  await expect(syncOrders).toHaveText("Sync Orders");
  await syncOrders.click();
  await expect(dialog).toHaveCount(0);
  await expect(register).toContainText("Posted · Review changes");
  await expect(register).toContainText("review Account mappings");
  expect(syncs).toBe(1);
  await expect(register).not.toContainText("Sync pending");
  await expect(register.getByText("15/02/26", { exact: true })).toHaveCount(
    records.length,
  );
  await expect(register.getByText("JPY 120", { exact: true })).toBeVisible();
  await expect(register).toContainText("USD 120.00");
  await expect(register).toContainText("IQD 120.000");
  await expect(register).toContainText("CLF 120.0001");
  await expect(register).toContainText("JPY 0.00000001");
  await expect(register.getByText("LYD 120.006", { exact: true })).toHaveCount(
    3,
  );
  await expect(register).toContainText("Cash on delivery");
  await page.getByTestId("channel-order-2").click();
  await expect(dialog).toContainText("15/02/26 · processing");
  await expect(dialog).toContainText("A refund needs review.");
  await expect(dialog).toContainText("LYD 30.001");
  await expect(page.getByTestId("channel-post")).toHaveCount(0);
  await expect(dialog.getByText("Exclude order")).toHaveCount(0);
  await dialog.getByText("Close", { exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByTestId("channel-order-1").click();
  await dialog.getByText("Exclude order").click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId("channel-order-1").click();
  await dialog.getByText("Restore order").click();
  await expect(dialog).toHaveCount(0);
  await expect(
    bar.getByRole("button", { name: "Account mappings" }),
  ).toHaveCount(0);
  await bar.getByTestId("channel-settings").click();
  const mappings = page.getByRole("menuitem", { name: "Account mappings" });
  await mappings.click();

  /**
   * Finds the labelled trigger even when its selected value changes.
   */
  function mappingField(label: string) {
    return dialog.getByRole("button", { name: label, exact: true });
  }

  /**
   * Chooses a mapping from the open list and checks its displayed value.
   */
  async function selectMapping(label: string, value: string) {
    const field = mappingField(label);
    await field.click();
    await page.getByRole("option", { name: value, exact: true }).click();
    await expect(field).toHaveText(value);
    await expect(page.getByRole("listbox")).toBeHidden();
  }

  await expect(mappingField("Store customer")).toBeVisible();
  await expect(mappingField("Store customer")).toHaveText(
    defaultCustomer.display_name,
  );
  await expect(mappingField("Sales income")).toHaveText(defaults[0].name);
  await expect(mappingField("Shipping income")).toHaveText(defaults[1].name);
  await expect(mappingField("Customer fee income")).toHaveText(
    defaults[2].name,
  );
  await expect(mappingField("WooPayments")).toHaveText("Leave for review");
  await expect(mappingField("Tax ID 23")).toHaveText("Leave for review");
  await expect(mappingField("Tax ID 24")).toHaveText("Leave for review");
  await expect(mappingField("bank_transfer")).toHaveText("Leave for review");
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await expect(dialog.locator("select")).toHaveCount(0);
  await dialog.getByText("I will post only", { exact: false }).click();
  await expect(save).toBeDisabled();
  await selectMapping("Store customer", customer.display_name);
  await selectMapping("Branch", "Main");
  await selectMapping("Tax ID 23", "VAT · 20%");
  await selectMapping("Tax ID 23", "Leave for review");
  await selectMapping("Tax ID 23", "VAT · 20%");
  for (const label of [
    "Sales income",
    "Shipping income",
    "Customer fee income",
  ]) {
    await selectMapping(label, sales.name);
  }
  await expect(save).toBeEnabled();
  const bankOption = page.getByRole("option", { name: bank.name });
  const cashOption = page.getByRole("option", { name: cash.name });
  await mappingField("WooPayments").click();
  await expect(bankOption).toBeVisible();
  await expect(cashOption).toHaveCount(0);
  await bankOption.click();
  await expect(page.getByRole("listbox")).toBeHidden();
  await mappingField("Cash on delivery").click();
  await expect(bankOption).toBeVisible();
  await page.getByRole("combobox", { expanded: true }).fill("till");
  await expect(bankOption).toHaveCount(0);
  await cashOption.click();
  await save.click();
  await expect(register).toContainText("Ready to post");
  await expect(register).not.toContainText("review Account mappings");
  await bar.getByTestId("channel-settings").click();
  await mappings.click();
  await expect(mappingField("Store customer")).toHaveText(
    customer.display_name,
  );
  await expect(mappingField("Tax ID 23")).toHaveText("VAT · 20%");
  await expect(mappingField("WooPayments")).toHaveText(bank.name);
  await expect(mappingField("Cash on delivery")).toHaveText(cash.name);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId("channel-order-1").click();
  await expect(dialog).toContainText("Woo clearing");
  await expect(dialog).toContainText("Invoice Store sales");
  await expect(dialog).toContainText("LYD 100.005");
  await expect(dialog).toContainText("LYD 20.001");
  const approval = dialog.getByText("I verified that", { exact: false });
  await expect(approval).toContainText("LYD 120.006");
  await expect(approval).toContainText("belongs on 15/02/26");
  await expect(page.getByTestId("channel-post")).toBeDisabled();
  await approval.click();
  await page.getByTestId("channel-post").click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId("channel-order-1").click();
  await expect(dialog).toContainText("View payment");
  await expect(page.getByTestId("channel-post")).toHaveCount(0);
  await dialog.getByText("Close", { exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId("channel-order-8").click();
  await expect(dialog).toContainText("Cash on delivery");
  await expect(dialog).toContainText("Invoice Maya Saleh");
  await expect(dialog).toContainText(
    "unique payment reference based on this order",
  );
  await expect(dialog).toContainText(cash.name);
  const confirmation = dialog.getByText("in one cash payment on", {
    exact: false,
  });
  await expect(confirmation).toContainText("LYD 120.006");
  await expect(confirmation).toContainText("in one cash payment on 15/02/26");
  await expect(confirmation).toContainText("haven’t been recorded yet");
  await expect(page.getByTestId("channel-post")).toBeDisabled();
  await confirmation.click();
  await page.getByTestId("channel-post").click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId("channel-order-8").click();
  await expect(dialog).toContainText("View payment");
  await expect(page.getByTestId("channel-post")).toHaveCount(0);
  await dialog.getByText("Close", { exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await bar.getByTestId("channel-settings").click();
  await page.getByText("Pause connection", { exact: true }).click();
  await expect(bar).toContainText("Resume connection");
  await expect(register).not.toContainText(/order webhooks|every 15 minutes/i);
  await expect(page.getByTestId("channel-sync")).toHaveCount(0);
  await bar.getByTestId("channel-settings").click();
  const disconnect = page.getByRole("menuitem", { name: "Disconnect store" });
  await expect(disconnect).toBeVisible();
  await expect(mappings).toHaveCount(0);
  await expect(
    page.locator(".bp6-overlay:focus-within").filter({ has: disconnect }),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(disconnect).toBeHidden();
  await bar.getByText("Resume connection").click();
  await expect(bar.getByTestId("channel-sync")).toBeVisible();
  const resumed = await openConnectionStatus(page);
  await expect(resumed.value("Order webhooks")).toHaveText("Enabled");
  await expect(resumed.value("Automatic sync")).toHaveText("Every 15 minutes");
  await resumed.close();
  await bar.getByTestId("channel-settings").click();
  await page.getByText("Disconnect store", { exact: true }).click();
  await page.getByRole("button", { name: "Disconnect store" }).click();
  const disconnected = await openConnectionStatus(page, "Disconnected");
  await expect(disconnected.value("Automatic sync")).toHaveText("Disabled");
  await disconnected.close();
  await bar.getByTestId("channel-connect").click();
  await expect(dialog.getByLabel("Store URL")).toHaveAttribute("readonly", "");
  await expect(dialog.getByLabel(/Consumer (key|secret)/)).toHaveCount(0);
  expect(posts).toBe(2);
});

/** Posts a partial credit, confirms the cash date and retries a later refund without reposting the sale. */
test("sync WooCommerce partial and full refunds on the original sale", async ({
  page,
}) => {
  await page.route(
    "**/api/organization/current",
    /**
     * Exercise display and submission with different browser and organization time zones.
     */
    async (route) => {
      const response = await route.fetch();
      const organization = await response.json();
      await route.fulfill({
        response,
        json: {
          ...organization,
          metadata: {
            ...organization.metadata,
            date_format: "DD/MM/YY",
            timezone: "Africa/Tripoli",
          },
        },
      });
    },
  );
  await page.route(
    /\/api\/customers\/24$/,
    /**
     * Show the mapped customer on the original sale approval.
     */
    (route) => route.fulfill({ json: { id: 24, display_name: "Store sales" } }),
  );
  await page.route(
    /\/api\/accounts(?:\?|$)/,
    /**
     * Return the original cash account without touching any ledger.
     */
    (route) => route.fulfill({ json: [{ id: 33, name: "Delivery till" }] }),
  );

  const partial = { id: "19", date: "2026-02-16", amount: 432, paid: false };
  const remainder = { id: "23", date: "2026-02-21", amount: 568, paid: true };
  const order = {
    id: 17,
    order_id: "17",
    number: "17",
    status: "ready",
    source_status: "completed",
    method: "cod",
    transaction_id: "",
    revision: "1".repeat(64),
    currency: "LYD",
    date: "2026-02-15",
    total: 1000,
    tax: 0,
    refund_total: 432,
    refunds: [partial],
    lines: [
      {
        kind: "product",
        description: "Workshop",
        amount: 1000,
        quantity: 1,
        tax: 0,
      },
    ],
    issues: [],
  };
  const state = {
    id: 1,
    configured: true,
    status: "connected",
    name: "WooCommerce",
    store_url: "https://shop.example.com",
    currency: "LYD",
    can_post: true,
    can_refund: false,
    product_tracking_enabled: true,
    orders_changed: true,
    version: 1,
    mappings: {
      customer_id: 24,
      confirm_non_inventory: false,
      gateways: [{ method: "cod", clearing_account_id: 33 }],
    },
  };
  await page.route(
    recordsUrl,
    /** Reflect changes to posted credits and refunds independently of the settings. */
    (route) => fulfillOrderPage(route, [order]),
  );
  const actions: string[] = [];
  await page.route(
    channelAndCommands,
    /**
     * Model a credit first, a separately verified return, then a final provider-confirmed refund.
     */
    async (route) => {
      const request = route.request();
      if (request.method() === "POST") {
        expect(request.url()).toMatch(/\/records\/17\/action$/);
        const body = request.postDataJSON();
        expect(body.channel_id).toBe(1);
        actions.push(body.action);
        expect(body.confirmed).toBe(true);
        expect(body.revision).toBe(order.revision);
        switch (body.action) {
          case "post":
            Object.assign(order, {
              status: "posted",
              invoice_id: 51,
              payment_id: 61,
            });
            Object.assign(partial, { credit_note_id: 71 });
            break;
          case "confirmRefund":
            expect(body.refund_id).toBe("19");
            expect(body.refund_date).toBe("2026-02-17");
            Object.assign(partial, { refund_payment_id: 81 });
            order.refunds.push(remainder);
            order.refund_total = 1000;
            order.source_status = "refunded";
            break;
          case "syncRefunds":
            Object.assign(remainder, {
              credit_note_id: 72,
              refund_payment_id: 82,
            });
            break;
          default:
            throw new Error("Unexpected refund action");
        }
        order.revision = String(actions.length + 1).repeat(64);
      }
      await route.fulfill({ json: state });
    },
  );

  await page.goto("/sales-channels");
  const register = page.getByTestId("sales-channels");
  const row = page.getByTestId("channel-order-17");
  const dialog = page.getByRole("dialog");
  const post = page.getByTestId("channel-post");
  const retry = dialog.getByRole("button", { name: "Retry refund sync" });
  const record = dialog.getByRole("button", {
    name: "Record returned payment",
  });
  const confirm = dialog.getByRole("button", {
    name: "Confirm returned payment",
  });
  const credit = dialog.getByRole("button", { name: "View credit note" });
  const payment = dialog.getByRole("button", { name: "View refund payment" });

  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(register).not.toContainText("review Account mappings");
  await row.click();
  await expect(dialog).toContainText(
    "permission to create and refund credit notes",
  );
  await expect(post).toHaveCount(0);
  await dialog.getByText("Close", { exact: true }).click();
  await expect(dialog).toHaveCount(0);
  state.can_refund = true;
  state.orders_changed = false;
  await page
    .locator(".dashboard__actions-bar--sales-channels")
    .getByRole("button", { name: "Refresh" })
    .click();
  await expect(register).not.toContainText("Sync pending");
  await row.click();
  await expect(dialog).toContainText("After refunds LYD 568.000");
  await expect(dialog).toContainText("Refund #19 · 16/02/26");
  await expect(dialog).toContainText("No money is sent.");
  await expect(dialog).toContainText(
    "Posting reduces stock for linked inventory items.",
  );
  await expect(dialog).not.toContainText("non-inventory sale");
  await expect(post).toHaveText("Post sale and refunds");
  await dialog
    .getByText("I verified that we collected", { exact: false })
    .click();
  await post.click();
  await expect(dialog).toHaveCount(0);

  await expect(
    page.getByText("Invoice, payment and credit notes recorded."),
  ).toBeVisible();
  await expect(register).toContainText("Posted · Review changes");
  await row.click();
  await expect(credit).toBeVisible();
  await expect(payment).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  await expect(post).toHaveCount(0);
  await record.click();
  const date = dialog.getByLabel("Date funds were returned");
  await expect(date).toHaveAttribute("min", partial.date);
  await date.fill("2026-02-15");
  await expect(confirm).toBeDisabled();
  await date.fill("2100-01-01");
  await expect(confirm).toBeDisabled();
  await date.fill("2026-02-16");
  const approval = dialog.getByText("I verified that LYD 432.000", {
    exact: false,
  });
  await approval.click();
  await expect(confirm).toBeEnabled();
  await date.fill("2026-02-17");
  await expect(confirm).toBeDisabled();
  await expect(approval).toContainText("17/02/26");
  await approval.click();
  await confirm.click();
  await expect(dialog).toHaveCount(0);

  await row.click();
  await expect(dialog).toContainText("After refunds LYD 0.000");
  await expect(dialog).toContainText("Refund #23 · 21/02/26");
  await expect(record).toHaveCount(0);
  await expect(post).toHaveCount(0);
  await retry.click();
  await expect(dialog).toHaveCount(0);
  await expect(register).not.toContainText("Posted · Review changes");
  await row.click();
  await expect(credit).toHaveCount(2);
  await expect(payment).toHaveCount(2);
  await expect(retry).toHaveCount(0);
  await expect(record).toHaveCount(0);
  await page.route(
    "**/api/credit-notes/refunds/82",
    /**
     * Check the second refund link opens its own payment in the native drawer.
     */
    (route) =>
      route.fulfill({
        json: {
          id: 82,
          reference_no: "WooCommerce #17 refund #23",
          credit_note: { credit_note_number: "CN-72" },
          formatted_amount: "LYD 568.000",
          formatted_date: "2026-02-21",
          from_account: { name: "Delivery till" },
        },
      }),
  );
  await payment.last().click();
  await expect(page.getByText("WooCommerce #17 refund #23")).toBeVisible();
  expect(actions).toEqual(["post", "confirmRefund", "syncRefunds"]);
});

/** Offer a path to setup without opening an unscoped transaction register. */
test("empty Transactions links to Connectors and a blank new store", async ({
  page,
}) => {
  await page.route(
    "**/api/sales-channels/woocommerce/connections",
    /**
     * Return an organization that has never connected a store.
     */
    (route) =>
      route.fulfill({
        json: {
          configured: true,
          authorization_available: true,
          connections: [],
        },
      }),
  );
  await page.goto("/sales-channels");
  await page.getByRole("link", { name: "Manage connectors" }).click();
  await expect(page).toHaveURL(/\/sales-channels\/connectors$/);
  await expect(page.getByText("No stores connected")).toBeVisible();
  await expect(page.getByRole("img", { name: "WooCommerce" })).toHaveCSS(
    "fill",
    "rgb(115, 128, 145)",
  );
  const addConnection = page.getByRole("button", { name: "Add Connection" });
  await expect(addConnection).toHaveClass(/bp6-minimal/);
  await addConnection.click();
  await expect(page.getByLabel("Store name")).toHaveValue("");
  await expect(page.getByLabel("Store URL")).toHaveValue("");
});

/** Exercise scoped menus, history, default selection and switching without carrying a reviewed selection. */
test("manages multiple connectors and remembers the selected transaction register", async ({
  page,
}) => {
  const stores = [
    {
      id: 4,
      name: "Archive",
      store_url: "https://old.example.com",
      status: "disconnected",
      version: 3,
    },
    {
      id: 7,
      name: "North",
      store_url: "https://north.example.com",
      status: "connected",
      version: 4,
    },
    {
      id: 8,
      name: "South",
      store_url: "https://branch.example.com",
      status: "connected",
      version: 4,
    },
  ];
  const reads: number[] = [];
  const recordReads: number[] = [];
  await page.route(
    /\/api\/sales-channels\/woocommerce/,
    /**
     * Keep identical order IDs in every register and reject missing or incorrect connection IDs.
     */
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const settings = { configured: true, authorization_available: true };
      if (url.pathname.endsWith("/connections"))
        return route.fulfill({ json: { ...settings, connections: stores } });
      const body = request.postDataJSON();
      const id = body?.channel_id ?? Number(url.searchParams.get("channel_id"));
      const store = stores.find(
        /**
         * Resolve the exact store requested by the app.
         */
        (candidate) => candidate.id === id,
      );
      if (!store) throw new Error("Unknown channel");
      if (url.pathname.endsWith("/records")) {
        recordReads.push(id);
        const records = registerOrders();
        records[0].number = store.name + "-1";
        return fulfillOrderPage(route, records);
      }
      if (url.pathname.endsWith("/status")) {
        expect(id).toBe(8);
        expect(body.version).toBe(store.version);
        store.status = body.status;
        store.version++;
      } else {
        expect(request.method()).toBe("GET");
        reads.push(id);
      }
      return route.fulfill({
        json: { ...settings, ...store, currency: "USD" },
      });
    },
  );
  await page.goto("/sales-channels/connectors");
  const menu = page.getByTestId("connector-actions-8");
  await expect(menu).toBeVisible();
  const logos = page
    .getByTestId("sales-channel-connectors")
    .getByRole("img", { name: "WooCommerce" });
  await expect(logos).toHaveCount(stores.length);
  await expect(logos.first()).toHaveCSS("fill", "rgb(115, 128, 145)");
  expect(reads).toEqual([]);
  const archive = await openConnectionStatus(page, "Disconnected");
  await expect(archive.dialog).toContainText(stores[0].name);
  await expect(archive.dialog).toContainText(stores[0].store_url);
  await expect(archive.value("Automatic sync")).toHaveText("Disabled");
  expect(reads).toEqual([4]);
  await page.keyboard.press("Escape");
  await expect(archive.dialog).toBeHidden();
  await menu.click();
  await page.getByText("Connector Preferences", { exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Connector Preferences" }),
  ).toBeVisible();
  expect(reads).toEqual([4, 8]);
  await page.getByRole("button", { name: "Cancel" }).click();
  await menu.click();
  await page.getByText("Pause connection", { exact: true }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await menu.click();
  await page.getByText("Resume connection", { exact: true }).click();
  await expect(page.getByText("Connected", { exact: true })).toHaveCount(2);
  await page.getByTestId("connector-actions-4").click();
  await page.getByText("Reconnect store", { exact: true }).click();
  await expect(page.getByLabel("Store URL")).toHaveValue(stores[0].store_url);
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(recordReads).toEqual([]);
  await page.goto("/sales-channels");
  const selector = page.getByTestId("channel-selector");
  await expect(selector).toHaveText("North");
  await expect(page.getByTestId("channel-order-1")).toContainText("North-1");
  expect(recordReads).toEqual([7]);
  const filter = page.getByRole("combobox", { name: "Status" });
  await filter.click();
  await page
    .getByRole("option", { name: "Awaiting payment", exact: true })
    .click();
  await page.getByLabel("Select row 1", { exact: true }).press("Space");
  await expect(
    page.getByRole("button", { name: "Exclude (1)", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await selector.click();
  for (const store of stores) {
    const option = page.getByRole("option", { name: store.name });
    const logo = option.getByRole("img", { name: "WooCommerce" });
    await expect(logo).toBeVisible();
    await expect(option).toContainText(store.store_url);
  }
  const search = page.getByPlaceholder("Search by store name or URL");
  const south = page.getByRole("option", { name: /South/ });
  const southLogo = south.getByRole("img", { name: "WooCommerce" });
  await expect(southLogo).toHaveCSS("fill", "rgb(115, 128, 145)");
  await search.press("ArrowUp");
  const activeColor = await south.getByText("South", { exact: true }).evaluate(
    /**
     * Read the active text color from the current theme.
     */
    (label) => getComputedStyle(label).color,
  );
  await expect(southLogo).toHaveCSS("fill", activeColor);
  await search.press("ArrowDown");
  await expect(southLogo).toHaveCSS("fill", "rgb(115, 128, 145)");
  await search.fill("branch.example");
  await expect(southLogo).toHaveCSS("fill", activeColor);
  await south.click();
  await expect(page).toHaveURL(/sales-channels\?channelId=8$/);
  await expect(page.getByTestId("channel-order-1")).toContainText("South-1");
  await expect(filter).toContainText("All statuses");
  await expect(
    page.getByLabel("Select row 1", { exact: true }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: "Clear selection" }),
  ).toHaveCount(0);

  /**
   * Check the Transactions menu against the current store, including archived registers.
   */
  async function checkStatusMenu(store: (typeof stores)[number]) {
    await page.getByTestId("channel-settings").click();
    await page
      .getByRole("menuitem", { name: "Connection status", exact: true })
      .click();
    const status = page.getByRole("dialog", { name: "Connection status" });
    await expect(status).toContainText(store.name);
    await expect(status).toContainText(store.store_url);
    await status.getByText("Close", { exact: true }).click();
    await expect(status).toBeHidden();
  }

  await checkStatusMenu(stores[2]);
  await page.goto("/sales-channels");
  await expect(selector).toContainText("South");
  await page.goto("/sales-channels/connectors");
  await page.getByTestId("connector-actions-4").click();
  await page.getByText("View Transactions", { exact: true }).click();
  await expect(page).toHaveURL(/sales-channels\?channelId=4$/);
  await expect(selector).toContainText("Archive");
  await expect(page.getByTestId("channel-order-1")).toContainText("Archive-1");
  await expect(page.getByTestId("channel-sync")).toHaveCount(0);
  await checkStatusMenu(stores[0]);
});

/** A single damaged register must not prevent navigation to another connection. */
test("switches away from a failed register and closes a dialog on history navigation", async ({
  page,
}) => {
  const stores = [
    {
      id: 5,
      name: "Unavailable",
      store_url: "https://offline.example.com",
      status: "paused",
      version: 3,
    },
    {
      id: 9,
      name: "Other",
      store_url: "https://other.example.com",
      status: "disconnected",
      version: 6,
    },
  ];
  await page.route(
    /\/api\/sales-channels\/woocommerce/,
    /**
     * Simulate a missing register, leaving the other disconnected store available for reconnection.
     */
    (route) => {
      const url = new URL(route.request().url());
      const settings = { configured: true, authorization_available: true };
      if (url.pathname.endsWith("/connections"))
        return route.fulfill({ json: { ...settings, connections: stores } });
      const unavailable = url.searchParams.get("channel_id") === "5";
      if (url.pathname.endsWith("/records")) {
        if (unavailable) return route.fulfill({ status: 500, json: {} });
        return fulfillOrderPage(route, []);
      }
      return route.fulfill({
        json: { ...settings, ...stores[unavailable ? 0 : 1] },
      });
    },
  );
  await page.goto("/sales-channels?channelId=5");
  await expect(page.getByText("Couldn’t load sales channels.")).toBeVisible();
  const status = await openConnectionStatus(page, "Paused");
  await expect(status.dialog).toContainText(stores[0].store_url);
  await status.close();
  await page.getByTestId("channel-selector").click();
  await page.getByRole("option", { name: /Other/ }).click();
  await page.getByTestId("channel-connect").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("channel-selector")).toContainText(
    "Unavailable",
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
