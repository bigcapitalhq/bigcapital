import { expect, test, type Page } from "@playwright/test";

const channelUrl = "/sales-channels?provider=stripe";
const stripe = {
  provider: "stripe",
  configured: true,
  authorization_available: false,
  store_url: "https://dashboard.stripe.com/acct_123456",
  name: "Stripe · acct_123456",
  status: "connected",
  currency: "USD",
  timezone: "Pacific/Marquesas",
  can_post: true,
  version: 1,
};
const sessionId = "cs_live_" + "1234567890".repeat(6);
const taxKey = "s" + "5".repeat(32);
const sale = {
  id: 21,
  order_id: sessionId,
  number: sessionId,
  source_status: "paid",
  status: "ready",
  date: "2026-02-12",
  currency: "USD",
  total: 110,
  tax: 10,
  refund_total: 0,
  method: "stripe",
  transaction_id: "pi_123456",
  revision: "a".repeat(64),
  issues: [],
  tax_labels: { [taxKey]: "VAT (10%)" },
  lines: [
    {
      kind: "product",
      description: "Workshop",
      quantity: 1,
      amount: 100,
      tax: 10,
      rate_id: taxKey,
    },
  ],
};

/** Grant channel access independently of other connectors and Stripe invoice payments. */
async function dashboard(page: Page, locked = false) {
  await page.route(
    "**/api/dashboard/boot",
    /** Supply a workspace administrator with the selected license state. */
    (route) =>
      route.fulfill({
        json: {
          abilities: [{ action: "manage", subject: "all" }],
          features: [
            {
              name: "stripe_sales_channel",
              is_accessible: !locked,
              is_locked: locked,
            },
            { name: "sales_tax", is_accessible: true },
          ],
        },
      }),
  );
}

/** Block all register requests when the workspace has no Stripe sales license. */
test("locked Stripe sales cannot read a register or enter a key", async ({
  page,
}) => {
  await dashboard(page, true);
  const requests: string[] = [];
  await page.route(
    "**/api/sales-channels/**",
    /** Record unexpected requests without forwarding any credentials. */
    (route) => {
      requests.push(route.request().url());
      return route.abort();
    },
  );
  await page.goto(channelUrl);
  await expect(page.getByTestId("channel-locked")).toContainText(
    "Stripe connector requires an Enterprise license",
    { timeout: 30_000 },
  );
  await expect(page.getByTestId("channel-connect")).toHaveCount(0);
  expect(requests).toEqual([]);
});

/** Reject full access keys and keep test sessions available for preview only. */
test("Stripe protects the restricted key and previews Checkout sessions in the workspace time zone", async ({
  page,
}) => {
  await dashboard(page);
  const testKey = "rk_test_" + "a".repeat(32);
  const testId = sessionId.replace("live", "test");
  const state = {
    ...stripe,
    store_url: "",
    name: "",
    version: 0,
    status: "disconnected",
    records: [] as (typeof sale)[],
  };
  let attempts = 0;
  await page.route(
    "**/api/sales-channels/**",
    /** Check that only the dedicated Stripe endpoint receives the key, including on retry. */
    async (route) => {
      const request = route.request();
      const body = request.postDataJSON();
      switch (request.method() + " " + new URL(request.url()).pathname) {
        case "GET /api/sales-channels/stripe":
          break;
        case "POST /api/sales-channels/stripe/connect":
          expect(body).toEqual({ version: 0, restricted_key: testKey });
          if (++attempts === 1)
            return route.fulfill({
              status: 400,
              json: { message: "Invalid key " + testKey },
            });
          Object.assign(state, stripe, {
            store_url: stripe.store_url + "/test",
          });
          break;
        case "POST /api/sales-channels/stripe/preview":
          expect(body).toEqual({
            from_date: "2026-02-01",
            to_date: "2026-02-28",
          });
          state.records = [{ ...sale, order_id: testId, number: testId }];
          break;
        default:
          throw new Error("Unexpected sales channel request");
      }
      return route.fulfill({ json: state });
    },
  );

  await page.goto(channelUrl);
  const register = page.getByTestId("sales-channels");
  const dialog = page.getByRole("dialog");
  const submit = page.getByTestId("channel-submit");
  await page.getByTestId("channel-connect").click();
  const key = dialog.getByLabel("Restricted API key");
  await expect(key).toHaveAttribute("type", "password");
  await expect(dialog).toContainText("read access");
  await expect(dialog).toContainText("can only reconnect to that live account");
  await key.fill("sk_live_" + "x".repeat(32));
  await submit.click();
  await expect(dialog.locator('input[type="password"]:invalid')).toHaveCount(1);
  expect(attempts).toBe(0);
  await key.fill(testKey);
  await submit.click();
  await expect(page.getByText(/Couldn’t connect Stripe/)).toBeVisible();
  await expect(key).toHaveValue("");
  await expect(page.locator("body")).not.toContainText(testKey);
  await key.fill(testKey);
  await submit.click();
  await expect(register).toContainText("Test mode");
  await expect(register).toContainText("Preview only");
  await expect(register).toContainText("Exclude sales already recorded");
  expect(page.url()).not.toContain(testKey);
  const saved = await page.evaluate(
    /** Inspect both browser stores after a failed and a successful connection. */
    (value) => JSON.stringify([localStorage, sessionStorage]).includes(value),
    testKey,
  );
  expect(saved).toBe(false);

  await page.getByTestId("channel-preview").click();
  await expect(dialog).toContainText(stripe.timezone);
  await dialog.getByLabel("From").fill("2026-02-01");
  await expect(dialog.getByLabel("Through")).toHaveAttribute(
    "max",
    "2026-03-03",
  );
  await dialog.getByLabel("Through").fill("2026-02-28");
  await submit.click();
  await register.getByRole("searchbox").fill(testId);
  await register.getByTestId("channel-order-21").click();
  await expect(dialog).toContainText(testId);
  await expect(
    dialog.getByRole("link", { name: "Open in Stripe" }),
  ).toHaveAttribute(
    "href",
    stripe.store_url + "/test/payments/" + sale.transaction_id,
  );
  await expect(dialog.getByTestId("channel-post")).toHaveCount(0);
  await dialog
    .getByRole("button", { name: "Close", exact: true })
    .last()
    .click();
  await page.getByTestId("channel-settings").click();
  await page.getByText("Replace API key", { exact: true }).click();
  await expect(dialog).toContainText("clears the current preview");
  await expect(key).toHaveValue("");
});

/** Require a bank account and explicit approval before posting one live Checkout session. */
test("Stripe maps a single clearing account and posts the reviewed revision", async ({
  page,
}) => {
  await dashboard(page);
  const customer = {
    id: 4,
    display_name: "Retail",
    active: true,
    currency_code: "USD",
  };
  const income = {
    id: 8,
    name: "Sales",
    account_type: "income",
    active: true,
    currency_code: "USD",
  };
  await page.route(
    /\/api\/customers(?:\?|$)/,
    /** List one active customer in the base currency. */
    (route) => route.fulfill({ json: { data: [customer] } }),
  );
  await page.route(
    "**/api/customers/4",
    /** Resolve the selected customer for the approval. */
    (route) => route.fulfill({ json: customer }),
  );
  await page.route(
    /\/api\/accounts(?:\?|$)/,
    /** Include cash to verify that Stripe offers bank clearing only. */
    (route) =>
      route.fulfill({
        json: [
          income,
          { ...income, id: 9, name: "Stripe clearing", account_type: "bank" },
          { ...income, id: 10, name: "Till", account_type: "cash" },
        ],
      }),
  );
  await page.route(
    "**/api/tax-rates",
    /** Return the rate matching the Checkout line. */
    (route) =>
      route.fulfill({
        json: [{ id: 11, name: "VAT", active: true, rate: 10 }],
      }),
  );
  const record = { ...sale, status: "review", issues: ["Map Stripe."] };
  const state = { ...stripe, records: [record] };
  let posts = 0;
  await page.route(
    "**/api/sales-channels/**",
    /** Serve the updated register after each validated action. */
    (route) => {
      const request = route.request();
      const body = request.postDataJSON();
      switch (request.method() + " " + new URL(request.url()).pathname) {
        case "GET /api/sales-channels/stripe":
          break;
        case "PUT /api/sales-channels/stripe/mappings":
          expect(body).toEqual({
            version: 1,
            customer_id: 4,
            sales_account_id: 8,
            shipping_account_id: 8,
            fee_account_id: 8,
            gateways: [{ method: "stripe", clearing_account_id: 9 }],
            taxes: [{ rate_id: taxKey, tax_rate_id: 11 }],
            confirm_non_inventory: true,
          });
          Object.assign(state, { version: 2, mappings: body });
          Object.assign(record, {
            status: "ready",
            issues: [],
            revision: "b".repeat(64),
          });
          break;
        case "POST /api/sales-channels/stripe/records/21/action":
          expect(body).toEqual({
            action: "post",
            confirmed: true,
            revision: "b".repeat(64),
          });
          posts++;
          Object.assign(record, {
            status: "posted",
            invoice_id: 51,
            payment_id: 52,
          });
          break;
        default:
          throw new Error("Unexpected sales channel request");
      }
      return route.fulfill({ json: state });
    },
  );
  await page.goto(channelUrl);
  const dialog = page.getByRole("dialog");
  await expect(page.getByTestId("sales-channels")).toContainText("Live mode", {
    timeout: 30_000,
  });
  await page.getByTestId("channel-mappings").click();
  await dialog.getByLabel("Store customer").selectOption("4");
  await dialog.getByLabel("Sales income").selectOption("8");
  await dialog.getByLabel("Shipping income").selectOption("8");
  const clearing = dialog.getByLabel("Stripe", { exact: true });
  await expect(clearing).toHaveAttribute("required", "");
  await expect(clearing.getByRole("option", { name: "Till" })).toHaveCount(0);
  await clearing.selectOption("9");
  await dialog.getByLabel("VAT (10%)").selectOption("11");
  await dialog.getByText("I will post only", { exact: false }).click();
  await page.getByTestId("channel-submit").click();
  const row = page.getByTestId("channel-order-21");
  await row.click();
  await expect(dialog).toContainText("Stripe clearing");
  const post = page.getByTestId("channel-post");
  await expect(post).toBeDisabled();
  await dialog.getByText("I verified that", { exact: false }).click();
  await post.click();
  await expect(dialog).toHaveCount(0);
  await row.click();
  await expect(dialog).toContainText("View invoice");
  await expect(dialog).toContainText("View payment");
  await expect(post).toHaveCount(0);
  expect(posts).toBe(1);
});

/** Keep Arabic setup readable and restrict outbound links to the Stripe Dashboard. */
test("Stripe shows localized preview guidance and ignores an invalid Dashboard URL", async ({
  page,
}) => {
  await dashboard(page);
  await page.route(
    "**/api/sales-channels/stripe",
    /** Supply a lookalike host and a review-only payment. */
    (route) =>
      route.fulfill({
        json: {
          ...stripe,
          store_url:
            "https://dashboard.stripe.com.example.org/acct_123456/test",
          records: [
            {
              ...sale,
              status: "review",
              issues: ["Refunded."],
              refund_total: 110,
            },
          ],
        },
      }),
  );
  await page.goto(channelUrl + "&lang=ar");
  await page.getByTestId("channel-order-21").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByTestId("sales-channels")).toContainText(
    "المعاينة فقط",
  );
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await expect(dialog.getByTestId("channel-post")).toHaveCount(0);
});

/** Mark imported Stripe invoices even when a manual invoice has the same customer and reference. */
test("Stripe invoice badges follow the posted channel link", async ({
  page,
}) => {
  await dashboard(page);
  const invoice = {
    id: 51,
    invoice_no: "INV-51",
    customer: { id: 4, display_name: "Retail" },
    customer_id: 4,
    invoice_date_formatted: "Feb 12, 2026",
    due_date: "2026-02-12",
    total_formatted: "$110.00",
    reference_no: "Stripe 1 #" + sessionId,
    is_delivered: true,
    is_fully_paid: true,
    entries: [],
  };
  const imported = { ...invoice, sales_channel_provider: "stripe" };
  const manual = { ...invoice, id: 52, invoice_no: "INV-52" };
  await page.route(
    /\/api\/sale-invoices(?:\?.*)?$/,
    /** Supply one linked invoice and one manual invoice with identical text. */
    (route) =>
      route.fulfill({
        json: { data: [imported, manual], pagination: { total: 2 } },
      }),
  );
  await page.route(
    "**/api/sale-invoices/51",
    /** Keep the detail drawer in sync with the channel invoice. */
    (route) => route.fulfill({ json: imported }),
  );
  await page.goto("/invoices");
  const row = page.locator('[data-invoice-id="51"]');
  await expect(row.getByRole("img", { name: "Stripe" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.locator('[data-invoice-id="52"]').getByRole("img", { name: "Stripe" }),
  ).toHaveCount(0);
  await row.getByText("Retail").click();
  const customer = page.getByRole("button", { name: "Retail" });
  await expect(
    customer.locator("..").getByRole("img", { name: "Stripe" }),
  ).toBeVisible();
});
