import { expect, test } from "@playwright/test";

const apiLists = [
  { path: "/items", endpoint: "/api/items", row: "item-row", field: "name" },
  {
    path: "/inventory-adjustments",
    endpoint: "/api/inventory-adjustments",
    row: "inventory-adjustment-row",
    field: "reference_no",
  },
  {
    path: "/items/categories",
    endpoint: "/api/item-categories",
    row: "category-row",
    field: "name",
    array: true,
  },
  {
    path: "/estimates",
    endpoint: "/api/sale-estimates",
    row: "estimate-row",
    field: "estimate_number",
  },
  {
    path: "/invoices",
    endpoint: "/api/sale-invoices",
    row: "invoice-row",
    field: "invoice_no",
  },
  {
    path: "/recurring-invoices",
    endpoint: "/api/recurring-invoices",
    row: "recurring-invoice-row",
    field: "profile_name",
  },
  {
    path: "/receipts",
    endpoint: "/api/sale-receipts",
    row: "receipt-row",
    field: "receipt_number",
  },
  {
    path: "/credit-notes",
    endpoint: "/api/credit-notes",
    row: "credit-note-row",
    field: "credit_note_number",
  },
  {
    path: "/payments-received",
    endpoint: "/api/payments-received",
    row: "payment-received-row",
    field: "payment_receive_no",
  },
  {
    path: "/bills",
    endpoint: "/api/bills",
    row: "bill-row",
    field: "bill_number",
  },
  {
    path: "/vendor-credits",
    endpoint: "/api/vendor-credits",
    row: "vendor-credit-row",
    field: "vendor_credit_number",
  },
  {
    path: "/payments-made",
    endpoint: "/api/bill-payments",
    row: "payment-made-row",
    field: "payment_number",
  },
  {
    path: "/customers",
    endpoint: "/api/customers",
    row: "customer-row",
    field: "display_name",
  },
  {
    path: "/vendors",
    endpoint: "/api/vendors",
    row: "vendor-row",
    field: "display_name",
  },
  {
    path: "/accounts",
    endpoint: "/api/accounts",
    searchIcon: "magnifying-glass",
    row: "account-row",
    field: "name",
    array: true,
  },
  {
    path: "/manual-journals",
    endpoint: "/api/manual-journals",
    row: "manual-journal-row",
    field: "journal_number",
  },
  {
    path: "/budgets",
    endpoint: "/api/budgets",
    row: "budget-row",
    field: "name",
  },
  {
    path: "/recurring-journals",
    endpoint: "/api/recurring-journals",
    row: "recurring-journal-row",
    field: "profile_name",
  },
  {
    path: "/bank-accounts",
    endpoint: "/api/banking/accounts",
    field: "name",
    array: true,
  },
  {
    path: "/expenses",
    endpoint: "/api/expenses",
    row: "expense-row",
    field: "formatted_date",
  },
];

test.beforeEach(async ({ page }) => {
  await page.route("**/api/dashboard/boot", async (route) => {
    const response = await route.fetch();
    const boot = await response.json();
    await route.fulfill({
      response,
      json: {
        ...boot,
        features: boot.features.map((feature: { name: string }) => ({
          ...feature,
          is_accessible: true,
        })),
      },
    });
  });
});

for (const list of apiLists) {
  test(`${list.path} searches automatically and resets pagination`, async ({
    page,
  }) => {
    const records = Array.from({ length: 21 }, (_, index) => ({
      id: index + 101,
      name: index === 0 ? "Alpha quick search" : `Beta quick search ${index}`,
      [list.field]:
        index === 0 ? "Alpha quick search" : `Beta quick search ${index}`,
      code: `QS${index}`,
      active: true,
      account_type: "bank",
      currency_code: "USD",
      amount: 42,
      total: 42,
      date: "2026-01-01",
      payment_date: "2026-01-01",
      due_date: "2026-02-01",
      expiration_date: "2026-02-01",
      customer: { display_name: "Test customer" },
      vendor: { display_name: "Test vendor" },
      payment_account: { name: "Bank" },
      deposit_account: { name: "Bank" },
      children: [],
      entries: [],
      categories: [],
      frequency: "month",
      repeat_interval: 1,
      status: "active",
      failure_count: 0,
    }));
    let releaseSearch = () => {};
    const searchGate = new Promise<void>((resolve) => {
      releaseSearch = resolve;
    });
    await page.route(
      (url) => url.pathname === list.endpoint,
      async (route) => {
        const params = new URL(route.request().url()).searchParams;
        const keyword = params.get("search_keyword") ?? "";
        if (keyword === "Alpha") await searchGate;
        const matching = records.filter((record) =>
          String(record[list.field])
            .toLowerCase()
            .includes(keyword.toLowerCase()),
        );
        const size = Number(params.get("page_size") ?? 20);
        const start = (Number(params.get("page") ?? 1) - 1) * size;
        await route.fulfill({
          json: list.array
            ? matching
            : {
                data: matching.slice(start, start + size),
                pagination: { total: matching.length },
              },
        });
      },
    );
    await page.goto(list.path);
    const alpha = list.row
      ? page
          .getByTestId(list.row)
          .filter({ hasText: "Alpha quick search" })
          .first()
      : page.getByText("Alpha quick search", { exact: true }).first();
    await expect(alpha).toBeVisible({ timeout: 30000 });
    if (!list.array) {
      await page.getByRole("button", { name: "Next page" }).click();
      await expect(alpha).toBeHidden();
    }
    const toolbar = page.locator(".dashboard__actions-bar");
    const button = toolbar.getByRole("button", {
      name: "Search...",
      exact: true,
    });
    await expect(
      button.locator(`svg[data-icon="${list.searchIcon ?? "search"}"]`),
    ).toBeVisible();
    if (list.path === "/recurring-invoices") {
      const refresh = toolbar.getByRole("button", { name: "Refresh" });
      await expect(
        refresh.locator('svg[data-icon="refresh-16"]'),
      ).toBeVisible();
    }
    await button.click();
    const input = page.getByRole("searchbox", {
      name: "Search...",
      exact: true,
    });
    const clear = page.getByRole("button", { name: "Clear", exact: true });
    const spinner = page.locator(".bp6-input-action .bp6-spinner");
    await expect(input).toBeFocused();
    await expect(clear).toHaveCount(0);
    const [request] = await Promise.all([
      page.waitForRequest((request) => {
        const url = new URL(request.url());
        return (
          url.pathname === list.endpoint &&
          url.searchParams.get("search_keyword") === "Alpha"
        );
      }),
      input.fill("Alpha"),
    ]);
    if (!list.array)
      expect(new URL(request.url()).searchParams.get("page")).toBe("1");
    try {
      await expect(clear).toBeVisible();
      await expect(spinner).toBeVisible();
      const [inputBox, clearBox, spinnerBox] = await Promise.all([
        input.boundingBox(),
        clear.boundingBox(),
        spinner.boundingBox(),
      ]);
      for (const control of [clearBox!, spinnerBox!]) {
        expect(
          Math.abs(
            control.y +
              control.height / 2 -
              (inputBox!.y + inputBox!.height / 2),
          ),
        ).toBeLessThanOrEqual(1);
      }
    } finally {
      releaseSearch();
    }
    await expect(alpha).toBeVisible();
    await expect(spinner).toHaveCount(0);
    if (list.row) await expect(page.getByTestId(list.row)).toHaveCount(1);
    await page.keyboard.press("Escape");
    await button.click();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("Alpha");
    await clear.click();
    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
    await expect(clear).toHaveCount(0);
    await expect(
      page.getByText("Beta quick search 1", { exact: true }).first(),
    ).toBeVisible();
  });
}

for (const list of [
  {
    path: "/tax-rates",
    endpoint: "/api/tax-rates",
    row: "tax-rate-row",
    rules: false,
  },
  {
    path: "/bank-rules",
    endpoint: "/api/banking/rules",
    row: "bank-rule-row",
    rules: true,
  },
]) {
  test(`${list.path} searches the complete list locally`, async ({ page }) => {
    const records = ["Alpha first", "Alpha second", "Beta third"].map(
      (name, index) => ({
        id: index + 1,
        name,
        rate: index + 1,
        rate_formatted: `${index + 1}%`,
        active: true,
        conditions: [],
        apply_if_transaction_type: "deposit",
        conditions_formatted: "Contains example",
        assign_account_name: "Bank",
        assign_category_formatted: "Income",
      }),
    );
    await page.route(
      (url) => url.pathname === list.endpoint,
      (route) => route.fulfill({ json: records }),
    );
    await page.goto(list.path);
    const rows = page.getByTestId(list.row);
    await expect(rows).toHaveCount(3, { timeout: 30000 });
    const handles = page.getByRole("button", { name: /^Reorder row / });
    if (list.rules) await expect(handles).toHaveCount(3);
    await page
      .locator(".dashboard__actions-bar")
      .getByRole("button", { name: "Search...", exact: true })
      .click();
    const input = page.getByRole("searchbox");
    await expect(input).toBeFocused();
    await input.fill("alpha");
    await expect(rows).toHaveCount(2);
    if (list.rules) await expect(handles).toHaveCount(0);
    await input.fill("No matching result");
    await expect(rows).toHaveCount(0);
    await expect(
      page.getByText("There is no results in the table.", { exact: false }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await expect(input).toBeFocused();
    await expect(rows).toHaveCount(3);
    if (list.rules) await expect(handles).toHaveCount(3);
  });
}
