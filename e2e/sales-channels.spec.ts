import { expect, test } from "@playwright/test";

/** Gives each store connection test an administrator with both accounting settings enabled. */
test.beforeEach(async ({ page }) => {
  await page.route(
    "**/api/dashboard/boot",
    /** Exercises both optional accounting settings with an administrator role. */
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
    /** Simulate an unlicensed self-hosted administrator. */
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
    /\/api\/sales-channels\/woocommerce(?:\/|$)/,
    /** Record unexpected reads and approval attempts without contacting a real store. */
    async (route) => {
      requests.push(route.request().url());
      await route.abort();
    },
  );
  await page.addInitScript(
    /** Seed a valid same-tab verifier from an earlier approval. */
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
    /** Supply two invoices for the same customer with different origins. */
    (route) =>
      route.fulfill({
        json: { data: [imported, manual], pagination: { total: 2 } },
      }),
  );
  await page.route(
    "**/api/sale-invoices/101",
    /** Keep the detail response consistent with the list. */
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

for (const approved of [true, false]) {
  /** Exercises the round trip through a simulated store in the same browser tab. */
  test(`WooCommerce returns after ${approved ? "approval" : "cancellation"}`, async ({
    page,
  }) => {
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
      records: [],
    };
    let finishes = 0;
    await page.route(
      "**/api/sales-channels/woocommerce",
      /** Supplies the current connection on both visits to the app. */
      (route) => route.fulfill({ json: state }),
    );
    await page.route(
      "**/api/sales-channels/woocommerce/authorize",
      /** Starts a read-only approval without accepting manually entered keys. */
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
      /** Verifies the same-tab secret and publishes the updated connection. */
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
            status: "connected",
            name: "WooCommerce",
            store_url: storeUrl,
            version: 1,
          });
        }
        await route.fulfill({ json: state });
      },
    );
    await page.goto("/sales-channels");
    const origin = new URL(page.url()).origin;
    const returnUrl = encodeURIComponent(
      `${origin}/sales-channels?woocommerce=return`,
    );
    const authorizationUrl = `${storeUrl}/wc-auth/v1/authorize?user_id=${flowId}&return_url=${returnUrl}`;
    await page.route(
      `${storeUrl}/**`,
      /** Keeps the browser on the mocked store until it returns to Bigcapital. */
      (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<a href="${origin}${returnPath}">Return to Bigcapital</a>`,
        }),
    );
    const dialog = page.getByRole("dialog");
    const connect = page.getByTestId("channel-connect");
    await connect.click();
    await expect(dialog.getByLabel("Consumer key")).toHaveCount(0);
    await dialog.getByLabel("Store name").clear();
    await dialog.getByLabel("Store URL").fill(storeUrl);
    await page.getByTestId("channel-switch-method").click();
    await dialog.getByLabel("Consumer key").fill("ck_" + "c".repeat(40));
    await page.getByTestId("channel-switch-method").click();
    await dialog
      .getByRole("button", { name: "Continue to WooCommerce" })
      .click();
    await expect(page).toHaveURL(authorizationUrl);
    await page.getByRole("link", { name: "Return to Bigcapital" }).click();
    await expect(page).toHaveURL(`${origin}/sales-channels?source=shop#orders`);
    await expect(
      page.getByText(
        approved ? "Store connected." : "WooCommerce approval cancelled.",
        { exact: false },
      ),
    ).toBeVisible();
    expect(finishes).toBe(1);
    if (approved) {
      await expect(page.getByTestId("channel-preview")).toBeVisible();
      await page.getByTestId("channel-settings").click();
      await page.getByText("Replace API keys", { exact: true }).click();
      await expect(dialog.getByLabel("Store URL")).toHaveAttribute(
        "readonly",
        "",
      );
      await page.getByTestId("channel-switch-method").click();
      await expect(dialog.getByLabel("Consumer key")).toHaveValue("");
    } else {
      await expect(connect).toBeEnabled();
    }
    await page.goto(returnPath);
    await expect(
      page.getByText("We couldn’t verify this WooCommerce approval.", {
        exact: false,
      }),
    ).toBeVisible();
    await expect(page).toHaveURL(`${origin}/sales-channels?source=shop#orders`);
    expect(finishes).toBe(1);
  });
}

/** Exercises the SDK casing, mapped preview, approval and refund safeguards without a live store. */
test("review WooCommerce sales and approve eligible WooPayments and cash orders", async ({
  page,
}) => {
  await page.route(
    "**/api/branches",
    /** Supplies the branch for the imported sale. */
    (route) => route.fulfill({ json: [{ id: 11, name: "Main" }] }),
  );
  await page.route(
    "**/api/tax-rates",
    /** Supplies one active non-compound tax rate. */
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
  const bank = { ...sales, id: 32, name: "Woo clearing", account_type: "bank" };
  const cash = {
    ...sales,
    id: 33,
    name: "Delivery till",
    account_type: "cash",
  };
  await page.route(
    /\/api\/customers(?:\?|$)/,
    /** Supplies one eligible store customer. */
    (route) => route.fulfill({ json: { data: [customer] } }),
  );
  await page.route(
    /\/api\/customers\/24$/,
    /** Loads the customer on the approval dialog. */
    (route) => route.fulfill({ json: customer }),
  );
  await page.route(
    /\/api\/accounts(?:\?|$)/,
    /** Separates income, cash and bank accounts by type. */
    (route) => route.fulfill({ json: [sales, bank, cash] }),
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
    /** Keeps foreign orders visible for review in their own currency. */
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
  let state = {
    configured: true,
    authorization_available: false,
    status: "disconnected",
    currency: "LYD",
    can_post: true,
    version: 0,
    name: "",
    store_url: "",
    records: [] as (typeof order)[],
  };
  let posts = 0;
  const consumerKey = "ck_" + "a".repeat(40);
  const consumerSecret = "cs_" + "b".repeat(40);
  await page.route(
    /\/api\/sales-channels\/woocommerce(?:\/|$)/,
    /** Returns a new register for each supported action and validates every request body. */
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
        case "POST/connect":
          expect(body).toEqual({
            version: 0,
            name: "WooCommerce",
            store_url: "https://shop.example.com",
            consumer_key: consumerKey,
            consumer_secret: consumerSecret,
          });
          state = {
            ...state,
            version: 1,
            status: "connected",
            name: body.name,
            store_url: body.store_url,
          };
          break;
        case "POST/preview":
          expect(body).toEqual({
            from_date: "2026-02-01",
            to_date: "2026-02-28",
          });
          state.records = [order, changed, delivery, ...foreign];
          break;
        case "PUT/mappings":
          expect(body).toMatchObject({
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
  await expect(register).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("channel-connect").click();
  await expect(dialog).toContainText("public HTTPS callback URL");
  await dialog.getByLabel("Store URL").fill("https://shop.example.com");
  await dialog.getByLabel("Consumer key").fill(consumerKey);
  await dialog.getByLabel("Consumer secret").fill(consumerSecret);
  await save.click();
  await page.getByTestId("channel-preview").click();
  await dialog.getByLabel("From").fill("2026-02-01");
  await dialog.getByLabel("Through").fill("2026-02-28");
  await save.click();
  await expect(register).toContainText("Posted · Review changes");
  await expect(
    register.getByRole("cell", { name: "JPY 120", exact: true }),
  ).toBeVisible();
  await expect(register).toContainText("USD 120.00");
  await expect(register).toContainText("IQD 120.000");
  await expect(register).toContainText("CLF 120.0001");
  await expect(register).toContainText("JPY 120.00000001");
  await expect(register).toContainText("LYD 360.018");
  await expect(register).toContainText("Cash on delivery");
  await page.getByTestId("channel-order-2").click();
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
  await page.getByTestId("channel-mappings").click();
  await dialog.getByLabel("Store customer").selectOption("24");
  await dialog.getByLabel("Branch").selectOption("11");
  await dialog.getByLabel("Tax ID 23").selectOption("12");
  for (const label of [
    "Sales income",
    "Shipping income",
    "Customer fee income",
  ]) {
    await dialog.getByLabel(label).selectOption("31");
  }
  const wooPayments = dialog.getByLabel("WooPayments", { exact: true });
  await expect(
    wooPayments.getByRole("option", { name: cash.name }),
  ).toHaveCount(0);
  await wooPayments.selectOption("32");
  const cod = dialog.getByLabel("Cash on delivery", { exact: true });
  await expect(cod.getByRole("option", { name: bank.name })).toHaveCount(1);
  await cod.selectOption("33");
  await dialog.getByText("I will post only", { exact: false }).click();
  await save.click();
  await expect(register).toContainText("Ready to post");
  await page.getByTestId("channel-order-1").click();
  await expect(dialog).toContainText("Woo clearing");
  await expect(dialog).toContainText("LYD 100.005");
  await expect(dialog).toContainText("LYD 20.001");
  await expect(
    dialog.getByText("I verified that", { exact: false }),
  ).toContainText("LYD 120.006");
  await expect(page.getByTestId("channel-post")).toBeDisabled();
  await dialog.getByText("I verified that", { exact: false }).click();
  await page.getByTestId("channel-post").click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId("channel-order-1").click();
  await expect(dialog).toContainText("View payment");
  await expect(page.getByTestId("channel-post")).toHaveCount(0);
  await dialog.getByText("Close", { exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId("channel-order-8").click();
  await expect(dialog).toContainText("Cash on delivery");
  await expect(dialog).toContainText(
    "unique payment reference based on this order",
  );
  await expect(dialog).toContainText(cash.name);
  const confirmation = dialog.getByText("in one cash payment on", {
    exact: false,
  });
  await expect(confirmation).toContainText("LYD 120.006");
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
  await page.getByTestId("channel-settings").click();
  await page.getByText("Pause connection", { exact: true }).click();
  await expect(register).toContainText("Resume connection");
  await expect(page.getByTestId("channel-preview")).toHaveCount(0);
  await register.getByText("Resume connection").click();
  await expect(page.getByTestId("channel-preview")).toBeVisible();
  await page.getByTestId("channel-settings").click();
  await page.getByText("Disconnect store", { exact: true }).click();
  await page.getByRole("button", { name: "Disconnect store" }).click();
  await page.getByTestId("channel-connect").click();
  await expect(dialog.getByLabel("Store URL")).toHaveAttribute("readonly", "");
  await expect(dialog.getByLabel("Consumer secret")).toHaveValue("");
  expect(posts).toBe(2);
});
