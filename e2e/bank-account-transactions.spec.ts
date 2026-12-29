import { expect, test, type Page } from "@playwright/test";

/**
 * Keeps register references distinct from the source bank feed IDs.
 */
function transaction(index: number) {
  const status = ["categorized", "matched", "manual"][index % 3];
  // The seventh ledger entry belongs to the same posting as the first.
  const posting = index === 6 ? 0 : index;
  const deposit = index % 2 === 0;
  return {
    reference_id: 201 + posting,
    reference_type: "CashflowTransaction",
    transaction_number: `TX-${index + 1}`,
    reference_number: `REF-${index + 1}`,
    uncategorized_transaction_id: status === "manual" ? null : 81 + posting,
    status,
    is_reconciled: posting === 0,
    formatted_status: status[0].toUpperCase() + status.slice(1),
    formatted_transaction_type: deposit ? "Other income" : "Other expense",
    date: "2026-12-15",
    formatted_date: "12/15/2026",
    deposit: deposit ? 450 : 0,
    withdrawal: deposit ? 0 : 25,
    formatted_deposit: deposit ? "$450.00" : "",
    formatted_withdrawal: deposit ? "" : "$25.00",
    running_balance: 1250 - index,
    formatted_running_balance: `$1,${250 - index}.00`,
  };
}

/**
 * Opens the All Transactions register with a paginated ledger response.
 */
async function openRegister(page: Page, count: number) {
  const account = {
    id: 101,
    name: "Operating",
    account_type: "bank",
    currency_code: "USD",
  };
  const requestedPages: number[] = [];
  await page.route(
    "**/api/banking/accounts",
    /**
     * Supplies the account selector.
     */
    (route) => route.fulfill({ json: [account] }),
  );
  await page.route(
    "**/api/accounts/101",
    /**
     * Supplies the current account.
     */
    (route) => route.fulfill({ json: account }),
  );
  await page.route(
    "**/api/banking/accounts/101/summary",
    /**
     * Keeps the neighboring bank feed tab available.
     */
    (route) => route.fulfill({ json: { total_uncategorized_transactions: 1 } }),
  );
  await page.route(
    /\/api\/banking\/transactions\?/,
    /**
     * Returns the requested page using the register's transactions envelope.
     */
    (route) => {
      const query = new URL(route.request().url()).searchParams;
      const current = Number(query.get("page"));
      const size = Number(query.get("page_size"));
      const start = (current - 1) * size;
      requestedPages.push(current);
      const transactions = [];
      for (let i = start; i < Math.min(start + size, count); i++) {
        transactions.push(transaction(i));
      }
      return route.fulfill({
        json: {
          transactions,
          pagination: { page: current, page_size: size, total: count },
        },
      });
    },
  );
  await page.goto("/bank-accounts/101/transactions?filter=all");
  await page.addStyleTag({
    content: '[class*="tsqd"] { pointer-events: none !important; }',
  });
  const card = page.getByTestId("all-transactions-card");
  const table = card.locator(".table--finance");
  const rows = table.getByTestId("all-transaction-row");
  if (count > 0) {
    await expect(rows.first()).toHaveText("TX-1", { timeout: 30000 });
  } else {
    await expect(
      card.getByText(/no deposit\/withdrawal transactions/i),
    ).toBeVisible({
      timeout: 30000,
    });
  }
  return { card, table, rows, requestedPages };
}

/**
 * Measures the fixed data columns independently of the trailing ghost cells.
 */
function widths(headers: Element[]) {
  return headers.map(
    /**
     * Reads the rendered width in CSS pixels.
     */
    (header) => header.getBoundingClientRect().width,
  );
}

test("the finance register fills the viewport and opens the referenced transaction", async ({
  page,
}) => {
  const { card, table, rows } = await openRegister(page, 3);
  const headers = table
    .locator(".bp6-table-column-header-cell")
    .filter({ hasText: /\S/ });
  await expect(headers).toHaveCount(8);
  await expect(rows.first().locator(".bp6-text-muted")).toHaveText("TX-1");
  await expect(table.getByText("Running balance", { exact: true })).toHaveCSS(
    "text-transform",
    "uppercase",
  );
  await expect(
    table.locator(".bp6-table-cell-ghost-row").first(),
  ).toBeVisible();
  await expect(table.getByText("$1,250.00")).toBeVisible();
  await expect(table.getByText("$25.00")).toBeVisible();
  const initial = await headers.evaluateAll(widths);
  await page.setViewportSize({ width: 1600, height: 900 });
  await expect
    .poll(
      /**
       * Waits for the card to reach the viewport's bottom margin.
       */
      () =>
        card.evaluate(
          /**
           * Reports the card's bottom edge after layout.
           */
          (element) => element.getBoundingClientRect().bottom,
        ),
    )
    .toBeCloseTo(870, 0);
  expect(await headers.evaluateAll(widths)).toEqual(initial);

  await page.route(
    "**/api/banking/transactions/203",
    /**
     * Resolves the manual posting by its ledger reference.
     */
    (route) =>
      route.fulfill({
        json: {
          ...transaction(2),
          id: 203,
          formatted_amount: "$450.00",
          transactions: [],
          description: "Manual posting details",
        },
      }),
  );
  await rows.nth(2).click();
  await expect(page.locator(".cashflow-drawer")).toContainText(
    "Manual posting details",
  );
});

/** Checks that each reconciliation code comes first and explains its meaning on hover. */
test("categorized transactions show their reconciliation status on hover", async ({
  page,
}) => {
  const { table } = await openRegister(page, 4);
  const categorized = table.locator(".bp6-table-cell").filter({
    has: page.getByText("Categorized", { exact: true }),
  });
  await expect(categorized).toHaveCount(2);

  for (const [index, [code, label]] of [
    ["R", "Reconciled"],
    ["U", "Unreconciled"],
  ].entries()) {
    const cell = categorized.nth(index);
    await expect(cell.locator(".bp6-tag.bp6-minimal")).toHaveText([
      code,
      "Categorized",
    ]);
    await cell.getByLabel(label, { exact: true }).hover();
    await expect(
      page.locator(".bp6-tooltip").getByText(label, { exact: true }),
    ).toBeVisible();
  }
});

test("the empty register fills the card and follows account tab navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { table, card } = await openRegister(page, 0);
  await expect(
    table.locator(".bp6-table-cell-ghost-row").first(),
  ).toBeVisible();
  expect(
    await table.evaluate(
      /**
       * Measures the grid below the account tabs, including the card's bottom inset.
       */
      (element) => window.innerHeight - element.getBoundingClientRect().bottom,
    ),
  ).toBeCloseTo(62, 0);
  await page.route(
    "**/api/banking/uncategorized/accounts/101*",
    /**
     * Provides the adjacent bank feed without accessing real transactions.
     */
    (route) =>
      route.fulfill({
        json: { data: [], pagination: { page: 1, page_size: 50, total: 0 } },
      }),
  );
  await page
    .getByRole("button", { name: /Uncategorized Transactions/ })
    .click();
  await expect(
    page.getByTestId("uncategorized-transactions-card"),
  ).toBeVisible();
  await page.goBack();
  await expect(card).toBeVisible();
});

test("row menus follow the posting status and bulk uncategorization sends only eligible feed IDs", async ({
  page,
}) => {
  const { table, rows } = await openRegister(page, 7);
  for (const [index, action] of ["Uncategorize", "Unmatch"].entries()) {
    await rows.nth(index).click({ button: "right" });
    await expect(page.getByRole("menuitem")).toHaveCount(1);
    await expect(page.getByRole("menuitem", { name: action })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem")).toHaveCount(0);
  }
  await rows.nth(2).click({ button: "right" });
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  await expect(table.getByLabel("Select row 2")).toBeDisabled();
  await expect(table.getByLabel("Select row 3")).toBeDisabled();
  const bulk = page.getByRole("button", { name: "Uncategorize", exact: true });
  const checkboxes = table.locator(".bp6-table-row-selection-cell label");
  await checkboxes.first().click();
  await expect(table.getByLabel("Select row 7")).toBeChecked();
  await checkboxes.nth(6).click();
  await expect(table.getByLabel("Select row 1")).not.toBeChecked();
  await expect(bulk).toBeHidden();
  await table.locator(".bp6-table-row-selection-header-cell label").click();
  const requests: string[][] = [];
  await page.route(
    "**/api/banking/categorize/**",
    /**
     * Intercepts the confirmation without modifying any bank data.
     */
    (route) => {
      const url = new URL(route.request().url());
      if (
        route.request().method() === "DELETE" &&
        url.pathname.endsWith("/bulk")
      ) {
        requests.push(
          url.searchParams.getAll("uncategorized_transaction_ids").sort(),
        );
      }
      return route.fulfill({ status: 204 });
    },
  );
  await bulk.click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Uncategorize" })
    .click();
  await expect(bulk).toBeHidden();
  expect(requests).toEqual([["81", "84"]]);
});

test("the register loads the next page under its sticky finance header", async ({
  page,
}) => {
  const { table, rows, requestedPages } = await openRegister(page, 51);
  await rows.first().hover();
  expect(requestedPages).toEqual([1]);
  await page.mouse.wheel(0, 3000);
  await expect(table.getByText("TX-51", { exact: true })).toBeVisible();
  expect(requestedPages).toEqual([1, 2]);
  await expect(rows.first()).not.toHaveText("TX-1");
  await expect(
    table.getByText("Transaction #", { exact: true }),
  ).toBeInViewport();
});
