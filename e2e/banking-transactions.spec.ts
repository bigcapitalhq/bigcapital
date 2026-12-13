import { expect, test, type Page } from "@playwright/test";

const transactionsPath = "/bank-accounts/101/transactions";
const account = {
  id: 101,
  name: "Checking",
  account_type: "bank",
  currency_code: "USD",
};

test.beforeEach(async ({ page }) => {
  await page.route("/api/accounts/101", (route) =>
    route.fulfill({ json: account }),
  );
  await page.route("/api/banking/accounts", (route) =>
    route.fulfill({ json: [account] }),
  );
  await page.route("/api/banking/accounts/101/summary", (route) =>
    route.fulfill({
      json: {
        total_uncategorized_transactions: 2,
        total_recognized_transactions: 1,
        total_pending_transactions: 1,
        total_excluded_transactions: 1,
      },
    }),
  );
});

test("bulk uncategorize keeps the bank ID across pages", async ({ page }) => {
  const transactions = Array.from({ length: 51 }, (_, index) => ({
    reference_type: "Expense",
    reference_id: index + 1,
    uncategorized_transaction_id: index + 100,
    formatted_date: "Jan 1, 2026",
    transaction_number: `TX-${index + 1}`,
    formatted_running_balance: "$1,234.56",
    status: index === 0 ? "matched" : "categorized",
    formatted_status: index === 0 ? "Matched" : "Categorized",
  }));
  await page.route(
    (url) => url.pathname === "/api/banking/transactions",
    (route) => {
      const query = new URL(route.request().url()).searchParams;
      const current = Number(query.get("page"));
      const pageSize = Number(query.get("page_size"));
      const start = (current - 1) * pageSize;
      const pagination = {
        page: current,
        page_size: pageSize,
        total: transactions.length,
      };
      return route.fulfill({
        json: {
          transactions: transactions.slice(start, start + pageSize),
          pagination,
        },
      });
    },
  );
  const uncategorize = "/api/banking/categorize/bulk**";
  await page.route(uncategorize, (route) => route.fulfill({ status: 204 }));

  await page.goto(transactionsPath);
  const first = page.getByText("TX-1", { exact: true });
  await expect(first).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("$1,234.56").first()).toBeVisible();
  await first.click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Unmatch" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page
    .getByRole("checkbox", { name: "Select row 2", exact: true })
    .press("Space");
  const bulk = page.getByRole("button", { name: "Uncategorize", exact: true });
  await expect(bulk).toBeVisible();
  await first.hover();
  await expect(async () => {
    await page.mouse.wheel(0, 2500);
    await expect(page.getByText("TX-51")).toBeInViewport({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await expect(bulk).toBeVisible();
  await bulk.click();
  const uncategorized = page.waitForRequest(uncategorize);
  await page.getByRole("button", { name: "Uncategorize Transactions" }).click();
  const request = await uncategorized;
  expect(request.method()).toBe("DELETE");
  expect(
    new URL(request.url()).searchParams.getAll("uncategorized_transaction_ids"),
  ).toEqual(["101"]);
});

test("bulk selection follows the linked bank transaction across ledger lines", async ({
  page,
}) => {
  const entry = {
    reference_type: "Expense",
    reference_id: 4,
    uncategorized_transaction_id: 21,
    status: "categorized",
  };
  await page.route(
    (url) => url.pathname === "/api/banking/transactions",
    (route) =>
      route.fulfill({
        json: {
          transactions: [
            { ...entry, formatted_withdrawal: "$15.00" },
            { ...entry, formatted_withdrawal: "$10.00" },
            { reference_type: "Expense", reference_id: 5, status: "manual" },
          ],
        },
      }),
  );
  await page.goto(transactionsPath);
  const rows = page.getByRole("checkbox", { name: /^Select row / });
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  await expect(rows.last()).toBeDisabled();
  await rows.first().press("Space");
  await expect(rows.nth(1)).toBeChecked();
  await rows.nth(1).press("Space");
  await expect(rows.first()).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: "Uncategorize", exact: true }),
  ).toBeHidden();
});

async function openBankStatement(page: Page) {
  const coffee = {
    description: "Coffee shop",
    assigned_category_formatted: "Other expense",
    assigned_account_name: "Meals",
    bank_rule_name: "Meal rule",
  };
  const responses = {
    "uncategorized/accounts/101": [
      {
        id: 11,
        description: "Client payment",
        formatted_deposit_amount: "$120.00",
      },
      { ...coffee, id: 12, is_recognized: true },
    ],
    recognized: [{ ...coffee, id: 72, uncategorized_transaction_id: 12 }],
    pending: [
      {
        plaid_transaction_id: "pending-13",
        description: "Hotel hold",
        formatted_withdrawal_amount: "$85.00",
      },
    ],
    exclude: [{ id: 14, description: "Duplicate fee" }],
  };
  for (const [endpoint, data] of Object.entries(responses)) {
    const pagination = { page: 1, page_size: 50, total: data.length };
    await page.route(
      (url) => url.pathname === `/api/banking/${endpoint}`,
      (route) => route.fulfill({ json: { data, pagination } }),
    );
  }

  await page.goto(`${transactionsPath}?filter=uncategorized`);
  await expect(page.getByText("$120.00")).toBeVisible({ timeout: 30_000 });
}

test("statement tabs scope actions to the active list", async ({ page }) => {
  await page.route("/api/banking/exclude/*", (route) =>
    route.fulfill({ status: 204 }),
  );
  await openBankStatement(page);
  await page.getByText("Recognized", { exact: true }).hover();
  await expect(page.getByText("Meals", { exact: true })).toBeVisible();
  const selectFirst = page.getByRole("checkbox", {
    name: "Select row 1",
    exact: true,
  });
  await selectFirst.press("Space");
  const exclude = page.getByRole("button", { name: "Exclude", exact: true });
  await expect(exclude).toBeVisible();
  await expect(page.getByText("Categorize Bank Transaction")).toBeHidden();

  await page.getByText(/Recognized \(1\)/).click();
  await expect(page.getByText("Meal rule")).toBeVisible();
  await expect(page.getByText("Meals", { exact: true })).toBeVisible();
  await expect(exclude).toBeHidden();
  await page.getByText("Coffee shop").click({ button: "right" });
  await expect(
    page.getByRole("menuitem", { name: "Categorize" }),
  ).toBeVisible();
  const excluded = page.waitForRequest("/api/banking/exclude/*");
  await page.getByRole("menuitem", { name: "Exclude", exact: true }).click();
  const request = await excluded;
  expect(request.method()).toBe("PUT");
  expect(new URL(request.url()).pathname).toBe("/api/banking/exclude/12");

  await page.getByText(/Pending \(1\)/).click();
  await expect(page.getByText("Hotel hold")).toBeVisible();
  await expect(page.getByText("$85.00")).toBeVisible();

  await page.getByText("Excluded", { exact: true }).click();
  await page.getByText("Duplicate fee").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Restore" })).toBeVisible();
  await page.keyboard.press("Escape");
  await selectFirst.press("Space");
  await expect(page.getByRole("button", { name: "Unexclude" })).toBeVisible();
});

test("categorization selection is separate from exclusion", async ({
  page,
}) => {
  await page.route("/api/banking/uncategorized/autofill**", (route) =>
    route.fulfill({ json: {} }),
  );
  await openBankStatement(page);
  await page.getByText("Client payment").click();
  await expect(page.getByText("Categorize Bank Transaction")).toBeVisible();
  await page.getByText("Multi Select", { exact: true }).click();

  const include = page.getByRole("checkbox", {
    name: "Include in categorization",
  });
  await expect(include).toHaveCount(2);
  await expect(include.first()).toBeChecked();
  await page.locator("label").filter({ has: include }).last().click();
  await expect(include.last()).toBeChecked();
  await include.first().press("Space");
  await expect(include.first()).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: "Exclude", exact: true }),
  ).toBeHidden();
});
