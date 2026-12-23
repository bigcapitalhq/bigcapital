import { expect, test } from "@playwright/test";

const channelUrl = "/sales-channels?provider=shopify";
const shop = "harbor-books.myshopify.com";
const taxKey = "s08a7bda24f903dbc72812b93a1fe4cd9";
const store = {
  provider: "shopify",
  configured: true,
  authorization_available: true,
  installation_url: "https://apps.shopify.com/bigcapital",
  store_url: "https://" + shop,
  name: "Harbor Books",
  status: "connected",
  currency: "USD",
  timezone: "Pacific/Marquesas",
  can_post: false,
  version: 1,
};
const order = {
  id: 1,
  order_id: "gid://shopify/Order/9007199254740993",
  number: "#1001",
  source_status: "PAID",
  status: "ready",
  date: "2026-02-12",
  currency: "USD",
  total: 120,
  tax: 20,
  refund_total: 0,
  method: "shopify_payments",
  transaction_id: "gid://shopify/OrderTransaction/987",
  revision: "a".repeat(64),
  issues: [],
  tax_labels: { [taxKey]: "UK VAT · 20%" },
  lines: [
    {
      kind: "product",
      description: "Workshop",
      quantity: 1,
      amount: 100,
      tax: 20,
      rate_id: taxKey,
    },
  ],
};

/** Enable the same sales channel and tax controls for each test workspace. */
test.beforeEach(async ({ page }) => {
  await page.route(
    "**/api/dashboard/boot",
    /** Give the operator access to settings and document drawers. */
    (route) =>
      route.fulfill({
        json: {
          abilities: [{ action: "manage", subject: "all" }],
          features: [
            { name: "woocommerce", is_accessible: true },
            { name: "shopify", is_accessible: true },
            { name: "sales_tax", is_accessible: true },
          ],
        },
      }),
  );
});

/** Enforce Shopify access independently while leaving the shared page available. */
test("a locked Shopify tab does not load its register or start pairing", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route(
    "**/api/dashboard/boot",
    /** Give the workspace access to WooCommerce only. */
    (route) =>
      route.fulfill({
        json: {
          abilities: [{ action: "manage", subject: "all" }],
          is_bigcapital_cloud: false,
          features: [
            { name: "woocommerce", is_accessible: true },
            { name: "shopify", is_accessible: false, is_locked: true },
          ],
        },
      }),
  );
  await page.route(
    /\/api\/sales-channels\/shopify(?:\/|$)/,
    /** A locked provider must receive neither queries nor pairing actions. */
    async (route) => {
      requests.push(route.request().url());
      await route.abort();
    },
  );
  await page.route(
    "**/api/sales-channels/woocommerce",
    /** Return a working register for the other provider. */
    (route) =>
      route.fulfill({
        json: {
          ...store,
          provider: "woocommerce",
          store_url: "https://woo.example.com",
          name: "Harbor Woo",
          records: [],
        },
      }),
  );
  await page.goto(channelUrl);
  await expect(page.getByTestId("channel-locked")).toContainText(
    "Shopify connector requires an Enterprise license",
    { timeout: 30_000 },
  );
  await expect(page.getByTestId("channel-connect")).toHaveCount(0);
  await page.getByRole("link", { name: "WooCommerce", exact: true }).click();
  await expect(page.getByTestId("sales-channels")).toContainText("Harbor Woo");
  expect(requests).toEqual([]);
});

/** Verify an approved Shopify installation before pairing it with the active workspace. */
test("Shopify pairs only after confirmation and stays separate from WooCommerce", async ({
  page,
}) => {
  const code = "E9J4X5K2";
  const nextCode = "H6WG37LM";
  let checks = 0;
  let connections = 0;
  const state = {
    ...store,
    store_url: "",
    name: "",
    version: 0,
    status: "disconnected",
    records: [] as (typeof order)[],
  };
  await page.route(
    "**/api/sales-channels/woocommerce",
    /** Use the same record ID and displayed order name in a different store. */
    (route) =>
      route.fulfill({
        json: {
          ...store,
          provider: "woocommerce",
          store_url: "https://woo.example.com",
          name: "Harbor Woo",
          records: [
            { ...order, order_id: "81", number: "1001", method: "cod" },
          ],
        },
      }),
  );
  await page.route(
    /\/api\/sales-channels\/shopify(?:\/|$)/,
    /** Simulate the embedded app approving the code between two checks. */
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(
        "/api/sales-channels/shopify",
        "",
      );
      const body = request.postDataJSON();
      const activeCode = connections ? nextCode : code;
      switch (request.method() + path) {
        case "GET":
          break;
        case "POST/pair":
          expect(state.status).toBe("disconnected");
          expect(body).toEqual({ version: state.version });
          return route.fulfill({ json: { code: activeCode } });
        case "POST/pair/check":
          expect(body).toEqual({ version: state.version, code: activeCode });
          if (++checks === 1)
            return route.fulfill({
              status: 400,
              json: { message: "Awaiting approval in Shopify." },
            });
          return route.fulfill({ json: { shop } });
        case "POST/connect":
          expect(state.status).toBe("disconnected");
          expect(body).toEqual({ version: state.version, code: activeCode });
          connections++;
          Object.assign(state, store, { version: state.version + 1 });
          break;
        case "POST/preview":
          expect(body).toEqual({
            from_date: "2026-02-01",
            to_date: "2026-02-28",
          });
          state.records = [order];
          break;
        case "POST/status":
          expect(body.version).toBe(state.version);
          state.status = body.status;
          state.version++;
          break;
        default:
          throw new Error("Unexpected request " + path);
      }
      return route.fulfill({ json: state });
    },
  );

  await page.goto("/sales-channels");
  const register = page.getByTestId("sales-channels");
  const dialog = page.getByRole("dialog");
  const submit = page.getByTestId("channel-submit");
  await expect(register).toContainText("Harbor Woo", { timeout: 30_000 });
  await page.getByRole("link", { name: "Shopify", exact: true }).click();
  await expect(page).toHaveURL(new RegExp("provider=shopify$"));
  await page.getByTestId("channel-connect").click();
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await expect(submit).toHaveText("Get pairing code");
  await submit.click();
  await expect(dialog).toContainText(code);
  await expect(dialog.getByRole("link")).toHaveAttribute(
    "href",
    store.installation_url,
  );
  expect(page.url()).not.toContain(code);
  const stored = await page.evaluate(
    /** Check the browser stores while the code is displayed. */
    (value) => JSON.stringify([localStorage, sessionStorage]).includes(value),
    code,
  );
  expect(stored).toBeFalsy();
  await submit.click();
  await expect(page.getByText("Awaiting approval in Shopify.")).toBeVisible();
  await expect(dialog).toContainText(code);
  await submit.click();
  await expect(dialog).toContainText(shop);
  await expect(dialog).not.toContainText(code);
  expect(connections).toBe(0);
  await submit.click();
  await expect(register).toContainText(store.name);
  expect(connections).toBe(1);
  await expect(register).toContainText("Preview only");
  await expect(register).toContainText("created in the last 60 days");
  await page.getByTestId("channel-preview").click();
  await expect(dialog).toContainText(store.timezone);
  await dialog.getByLabel("From").fill("2026-02-01");
  await expect(dialog.getByLabel("Through")).toHaveAttribute(
    "max",
    "2026-03-03",
  );
  await dialog.getByLabel("Through").fill("2026-02-28");
  await submit.click();
  const row = register.getByTestId("channel-order-1");
  await expect(row).toHaveText("#1001");
  await row.click();
  await expect(
    dialog.getByRole("link", { name: "Open in Shopify" }),
  ).toHaveAttribute("href", store.store_url + "/admin/orders/9007199254740993");
  await expect(dialog).toContainText("Preview only");
  await expect(dialog).toContainText("UK VAT · 20%");
  await expect(dialog.getByTestId("channel-post")).toHaveCount(0);
  await dialog
    .getByRole("button", { name: "Close", exact: true })
    .last()
    .click();
  await page.getByRole("link", { name: "WooCommerce" }).click();
  await expect(register).toContainText("Harbor Woo");
  await expect(register).toContainText("Cash on delivery");
  await expect(row).toHaveText("#1001");
  const settings = page.getByTestId("channel-settings");
  await settings.click();
  await expect(
    page.getByText("Replace API keys", { exact: true }),
  ).toBeVisible();
  await settings.click();
  await page.getByRole("link", { name: "Shopify", exact: true }).click();
  await expect(register).toContainText("Shopify Payments");
  const reconnect = page.getByText("Reconnect store", { exact: true });
  const disconnect = page.getByText("Disconnect store", { exact: true });
  await settings.click();
  await expect(disconnect).toBeVisible();
  await expect(reconnect).toHaveCount(0);
  await page.getByText("Pause connection", { exact: true }).click();
  await expect(page.getByTestId("channel-preview")).toHaveCount(0);
  await settings.click();
  await expect(disconnect).toBeVisible();
  await expect(reconnect).toHaveCount(0);
  await settings.click();
  await register.getByText("Resume connection").click();
  await settings.click();
  await disconnect.click();
  await expect(page.getByText(/uninstall it in Shopify admin/)).toBeVisible();
  await page.getByRole("button", { name: "Disconnect store" }).click();
  await reconnect.click();
  await expect(dialog).toContainText(store.store_url);
  await submit.click();
  await expect(dialog).toContainText(nextCode);
  await submit.click();
  await expect(dialog).toContainText(shop);
  await submit.click();
  await expect(page.getByTestId("channel-preview")).toBeVisible();
  await expect(reconnect).toHaveCount(0);
  expect(connections).toBe(2);
});

/** Keep an invalid workspace time zone from changing the date range or breaking the register. */
test("Shopify previews explain invalid time zones in Arabic", async ({
  page,
}) => {
  await page.route(
    "**/api/sales-channels/shopify",
    /** Simulate a migrated workspace with an unsupported time zone name. */
    (route) =>
      route.fulfill({
        json: { ...store, timezone: "Unknown/Zone", records: [] },
      }),
  );
  await page.goto(channelUrl + "&lang=ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const register = page.getByTestId("sales-channels");
  await expect(register).toContainText("المعاينة فقط");
  await page.getByTestId("channel-preview").click();
  await expect(
    page.getByText(/المنطقة الزمنية لمساحة العمل.*Unknown\/Zone/),
  ).toBeVisible();
  await expect(page.getByTestId("channel-submit")).toHaveCount(0);
});

/** Dismissing the form discards the code and never redirects to an untrusted listing. */
test("Shopify pairing stays local to the dialog", async ({ page }) => {
  await page.route(
    "**/api/sales-channels/shopify",
    /** Supply a listing URL that resembles the App Store but has a different host. */
    (route) =>
      route.fulfill({
        json: {
          ...store,
          status: "disconnected",
          installation_url: "https://apps.shopify.com.example.org/bigcapital",
          records: [],
        },
      }),
  );
  await page.route(
    "**/api/sales-channels/shopify/pair",
    /** Issue a code for the current dialog only. */
    (route) => route.fulfill({ json: { code: "89FA9QWX" } }),
  );
  await page.goto(channelUrl);
  const dialog = page.getByRole("dialog");
  const connect = page.getByTestId("channel-connect");
  await connect.click();
  await page.getByTestId("channel-submit").click();
  await expect(dialog).toContainText("89FA9QWX");
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await connect.click();
  await expect(dialog).not.toContainText("89FA9QWX");
  await expect(page.getByTestId("channel-submit")).toHaveText(
    "Get pairing code",
  );
});

/** Distinguish invoice origins by the linked provider even if references or customers match. */
test("Shopify and WooCommerce invoices keep distinct customer badges", async ({
  page,
}) => {
  const common = {
    customer: { id: 17, display_name: "Harbor Market" },
    customer_id: 17,
    due_date: "2026-01-30",
    invoice_date_formatted: "Jan 15, 2026",
    total_formatted: "$120.00",
    entries: [],
    is_delivered: true,
    is_fully_paid: true,
    reference_no: "Shopify #1001",
  };
  const imported = {
    ...common,
    id: 101,
    invoice_no: "INV-101",
    sales_channel_provider: "shopify",
  };
  const woo = {
    ...common,
    id: 102,
    invoice_no: "INV-102",
    sales_channel_provider: "woocommerce",
  };
  const manual = { ...common, id: 103, invoice_no: "INV-103" };
  await page.route(
    /\/api\/sale-invoices(?:\?.*)?$/,
    /** Return two linked invoices and one manual entry for the same customer. */
    (route) =>
      route.fulfill({
        json: { data: [imported, woo, manual], pagination: { total: 3 } },
      }),
  );
  await page.route(
    "**/api/sale-invoices/101",
    /** Share the linked invoice with the detail drawer. */
    (route) => route.fulfill({ json: imported }),
  );
  await page.goto("/invoices");
  const shopifyInvoice = page.locator('[data-invoice-id="101"]');
  const wooInvoice = page.locator('[data-invoice-id="102"]');
  const manualInvoice = page.locator('[data-invoice-id="103"]');
  await expect(
    shopifyInvoice.getByText("Shopify", { exact: true }),
  ).toBeVisible();
  await expect(
    wooInvoice.getByRole("img", { name: "WooCommerce" }),
  ).toBeVisible();
  await expect(wooInvoice.getByText("Shopify", { exact: true })).toHaveCount(0);
  await expect(manualInvoice.getByText("Shopify", { exact: true })).toHaveCount(
    0,
  );
  await shopifyInvoice.getByText(common.customer.display_name).click();
  const customer = page.getByRole("button", {
    name: common.customer.display_name,
  });
  await expect(
    customer.locator("..").getByText("Shopify", { exact: true }),
  ).toBeVisible();
});

/** Check the Shopify mapping contract, explicit approval and refund review on a posted invoice. */
test("Shopify posts one reviewed payment to bank clearing and preserves both links", async ({
  page,
}) => {
  const customer = {
    id: 24,
    display_name: "Retail",
    active: true,
    currency_code: "USD",
  };
  const sales = {
    id: 31,
    name: "Sales",
    account_type: "income",
    active: true,
    currency_code: "USD",
  };
  const bank = {
    ...sales,
    id: 32,
    name: "Shopify clearing",
    account_type: "bank",
  };
  const cash = { ...sales, id: 33, name: "Till", account_type: "cash" };
  await page.route(
    /\/api\/customers(?:\?|$)/,
    /** Supply a base-currency retail customer. */
    (route) => route.fulfill({ json: { data: [customer] } }),
  );
  await page.route(
    "**/api/customers/24",
    /** Resolve the customer shown in the approval. */
    (route) => route.fulfill({ json: customer }),
  );
  await page.route(
    /\/api\/accounts(?:\?|$)/,
    /** Make an ineligible cash account available to catch filtering errors. */
    (route) => route.fulfill({ json: [sales, bank, cash] }),
  );
  await page.route(
    "**/api/tax-rates",
    /** Supply a matching tax rate. */
    (route) =>
      route.fulfill({
        json: [{ id: 12, name: "VAT", active: true, rate: 20 }],
      }),
  );
  let posts = 0;
  const record = {
    ...order,
    status: "review",
    issues: ["Map Shopify Payments."],
  };
  const state = { ...store, can_post: true, records: [record] };
  await page.route(
    /\/api\/sales-channels\/shopify(?:\/|$)/,
    /** Validate mapping identifiers, revision checks and linked accounting documents. */
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(
        "/api/sales-channels/shopify",
        "",
      );
      const body = request.postDataJSON();
      switch (request.method() + path) {
        case "GET":
          break;
        case "PUT/mappings":
          expect(body).toEqual({
            version: 1,
            customer_id: 24,
            sales_account_id: 31,
            shipping_account_id: 31,
            fee_account_id: 31,
            gateways: [{ method: "shopify_payments", clearing_account_id: 32 }],
            taxes: [{ rate_id: taxKey, tax_rate_id: 12 }],
            confirm_non_inventory: true,
          });
          Object.assign(state, { version: 2, mappings: body });
          Object.assign(record, {
            status: "ready",
            issues: [],
            revision: "b".repeat(64),
          });
          break;
        case "POST/records/1/action":
          expect(body).toEqual({
            action: "post",
            confirmed: true,
            revision: "b".repeat(64),
          });
          posts++;
          Object.assign(record, {
            status: "posted",
            invoice_id: 41,
            payment_id: 42,
          });
          break;
        case "POST/preview":
          Object.assign(record, {
            refund_total: 10,
            issues: ["A partial refund needs review."],
          });
          break;
        default:
          throw new Error("Unexpected request " + path);
      }
      await route.fulfill({ json: state });
    },
  );
  await page.goto(channelUrl);
  const dialog = page.getByRole("dialog");
  const submit = page.getByTestId("channel-submit");
  await page.getByTestId("channel-mappings").click();
  await expect(dialog).not.toContainText("WooPayments");
  await expect(dialog).not.toContainText("Customer fee income");
  await dialog.getByLabel("Store customer").selectOption("24");
  await dialog.getByLabel("Sales income").selectOption("31");
  await dialog.getByLabel("Shipping income").selectOption("31");
  const clearing = dialog.getByLabel("Shopify Payments", { exact: true });
  await expect(clearing.getByRole("option", { name: "Till" })).toHaveCount(0);
  await clearing.selectOption("32");
  await dialog.getByLabel("UK VAT · 20%").selectOption("12");
  await dialog.getByText("I will post only", { exact: false }).click();
  await submit.click();
  await page.getByTestId("channel-order-1").click();
  await expect(dialog).toContainText("Shopify clearing");
  const post = page.getByTestId("channel-post");
  await expect(post).toBeDisabled();
  await dialog.getByText("I verified that", { exact: false }).click();
  await post.click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId("channel-preview").click();
  await submit.click();
  await expect(page.getByTestId("sales-channels")).toContainText(
    "Posted · Review changes",
  );
  await page.getByTestId("channel-order-1").click();
  await expect(dialog).toContainText("A partial refund needs review.");
  await expect(dialog).toContainText("View invoice");
  await expect(dialog).toContainText("View payment");
  await expect(post).toHaveCount(0);
  expect(posts).toBe(1);
});
