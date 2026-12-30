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
async function openRegister(
  page: Page,
  count: number,
  revision?: {
    pending: boolean;
    reconciled: boolean;
    row?: ReturnType<typeof transaction>;
  },
) {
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
        const row = transaction(i);
        transactions.push(
          revision && i === 0
            ? {
                ...(revision.row ?? row),
                has_bank_update: revision.pending,
                is_reconciled: revision.reconciled,
              }
            : row,
        );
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
    await expect(rows.first()).toHaveText(
      revision?.row?.transaction_number ?? "TX-1",
      { timeout: 30000 },
    );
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

/** Serve the review, account picker and register from the same posting fixture. */
async function prepareBankUpdate(
  page: Page,
  sources: {
    id: number;
    description: string;
    amount: number;
    correction?: { version: string; amount: number };
  }[],
  { row = transaction(0), reconciled = false, memo = "Original memo" } = {},
) {
  const revision = { pending: true, reconciled, row };
  const requests: unknown[] = [];
  const expense = row.withdrawal > 0;
  const creditAccountName = expense ? "Travel" : "Sales";
  const source = { date: row.date, currency_code: "USD" };
  await page.route(
    `**/api/banking/categorize/${row.uncategorized_transaction_id}/bank-update`,
    /** Return the group or accept the decision without contacting a bank. */
    async (route) => {
      if (route.request().method() === "POST") {
        requests.push(route.request().postDataJSON());
        revision.pending = false;
        return route.fulfill({ status: 200, body: "" });
      }
      return route.fulfill({
        json: {
          account_id: 101,
          account_name: "Operating",
          posting_id: row.reference_id,
          is_locked: false,
          reconciliation_id: reconciled ? 51 : null,
          reconciliation_account_id: reconciled ? 101 : null,
          reconciliation_account_name: reconciled ? "Operating" : null,
          can_recategorize: !reconciled,
          posting: {
            ...source,
            credit_account_id: 1020,
            credit_account_name: creditAccountName,
            transaction_number: row.transaction_number,
            transaction_type: expense ? "OtherExpense" : "OtherIncome",
            description: memo,
            reference_no: row.reference_number,
            exchange_rate: 1,
          },
          rows: sources.map(
            /** Resolve only the changed sources when the reviewer keeps the posting. */
            ({ correction, ...original }) => ({
              ...source,
              ...original,
              update: correction
                ? {
                    ...source,
                    ...correction,
                    removed: false,
                    resolved: !revision.pending,
                  }
                : null,
            }),
          ),
        },
      });
    },
  );
  await page.route(
    /\/api\/accounts(\?|$)/,
    /** Supply the income or expense account selected on the original posting. */
    (route) =>
      route.fulfill({
        json: [
          {
            id: 1020,
            name: creditAccountName,
            account_type: expense ? "expense" : "income",
            active: true,
            currency_code: "USD",
          },
        ],
      }),
  );
  await openRegister(page, 1, revision);
  return requests;
}

/** Simulate a provider revision on the second source of a grouped deposit. */
async function openGroupedBankUpdate(page: Page, reconciled = false) {
  const requests = await prepareBankUpdate(
    page,
    [
      { id: 81, description: "Customer deposit", amount: 400 },
      {
        id: 82,
        description: "Corrected deposit",
        amount: 50,
        correction: { version: "revision-two", amount: 55 },
      },
    ],
    { reconciled },
  );
  const badge = page.getByTestId("bank-update-badge");
  await badge.click();
  const drawer = page.getByTestId("bank-update-drawer");
  await expect(drawer).toContainText("Corrected deposit");
  await expect(drawer).toContainText("transactions you categorized together");
  await expect(drawer).toContainText("450.00 USD");
  await expect(drawer).toContainText("455.00 USD");
  return { badge, drawer, requests };
}

/** Review a single corrected withdrawal and cancel without changing the books. */
test("a single Uber withdrawal shows the bank correction and lets the user cancel recategorization", async ({
  page,
}) => {
  const row = {
    ...transaction(0),
    transaction_number: "CF-00001",
    formatted_transaction_type: "Other expense",
    withdrawal: 6.33,
    formatted_withdrawal: "$6.33",
    deposit: 0,
    formatted_deposit: "",
  };
  const source = { date: row.date, currency_code: "USD" };
  const memo = "Ride to the office";
  /** Count any unexpected resolution while showing the corrected fare. */
  const requests = await prepareBankUpdate(
    page,
    [
      {
        id: 81,
        description: "Uber",
        amount: -6.33,
        correction: { version: "fare-correction", amount: -11.33 },
      },
    ],
    { row, memo },
  );
  const tag = page.getByRole("button", { name: "Bank updated", exact: true });
  await expect(tag).toHaveClass(/\bbp6-tag\b/);
  await expect(tag).not.toHaveClass(/\bbp6-minimal\b/);
  await expect(page.getByLabel("Select row 1")).toBeDisabled();
  await page.getByTestId("all-transaction-row").click({ button: "right" });
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  await tag.press("Enter");
  const drawer = page.getByTestId("bank-update-drawer");
  await expect(drawer).toBeVisible();
  await expect(page.locator(".bp6-drawer")).toHaveCount(1);
  for (const text of ["Uber", "CF-00001", "6.33", "11.33", "5.00"]) {
    await expect(drawer.getByText(text).first()).toBeVisible();
  }
  await expect(drawer).toContainText("-5.00 USD");
  await expect(drawer.getByText("Operating", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Travel", { exact: true })).toBeVisible();
  const explanation = drawer.getByRole("heading", {
    name: "Why am I seeing this?",
  });
  await expect(explanation).toBeVisible();
  await expect(drawer).toContainText(
    "Banks can update transactions after they post.",
  );
  await expect(drawer).toContainText(
    "a different amount from the one in your books",
  );
  const review = drawer.getByTestId("bank-update-review");
  await review.click();
  await expect(explanation).toBeHidden();
  const description = drawer.locator("textarea");
  await expect(description).toHaveValue(memo);
  await drawer.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(description).toBeHidden();
  await expect(review).toBeVisible();
  await expect(explanation).toBeVisible();
  await expect(drawer).toContainText("11.33");
  expect(requests).toEqual([]);
});

/** Confirm a revised group using one request with the original posting details. */
test("a bank update replaces a grouped posting only after confirmation", async ({
  page,
}) => {
  const { badge, drawer, requests } = await openGroupedBankUpdate(page);
  await drawer.getByTestId("bank-update-review").click();
  const memo = drawer.locator("textarea");
  await expect(memo).toHaveValue("Original memo");
  await memo.fill("Corrected memo");
  await drawer.getByTestId("bank-update-apply").click();
  const alert = page.locator(".bp6-alert");
  await expect(alert).toContainText("455.00 USD");
  expect(requests).toEqual([]);
  await alert.getByText("Apply bank update", { exact: true }).click();
  await expect(drawer).toBeHidden();
  await expect(badge).toBeHidden();
  expect(requests[0]).not.toHaveProperty("posting.credit_account_name");
  expect(requests).toEqual([
    {
      action: "apply",
      posting_id: 201,
      versions: ["revision-two"],
      posting: expect.objectContaining({
        credit_account_id: 1020,
        description: "Corrected memo",
        reference_no: "REF-1",
        transaction_type: "other_income",
      }),
    },
  ]);
});

/** Allow acknowledgment of a reconciled revision without offering a destructive action. */
test("a reconciled bank update can be kept but cannot be reposted", async ({
  page,
}) => {
  const { badge, drawer, requests } = await openGroupedBankUpdate(page, true);
  await expect(drawer.getByTestId("bank-update-reconciliation")).toBeVisible();
  await expect(drawer.getByTestId("bank-update-review")).toHaveCount(0);
  await drawer.getByTestId("bank-update-keep").click();
  await page
    .locator(".bp6-alert")
    .getByText("Keep as recorded", { exact: true })
    .click();
  await expect(drawer).toBeHidden();
  await expect(badge).toBeHidden();
  expect(requests).toEqual([
    { action: "keep", posting_id: 201, versions: ["revision-two"] },
  ]);

  await page.route(
    "**/api/banking/reconciliations/51",
    /** Expose the same posting from the completed statement. */
    (route) =>
      route.fulfill({
        json: {
          reconciliation: {
            id: 51,
            account_id: 101,
            status: "reconciled",
            start_date: "2026-12-01",
            end_date: "2026-12-31",
          },
          meta: { account_name: "Operating", is_latest: true },
          transactions: [
            {
              ...transaction(0),
              key: "CashflowTransaction:201:1",
              transaction_type_label: "Other income",
              debit: 450,
              formatted_debit: "$450.00",
              is_checked: true,
              uncategorized_transaction_ids: [81, 82],
            },
          ],
        },
      }),
  );
  await page.route(
    "**/api/banking/transactions/201",
    /** A kept update stays accessible through the categorized transaction. */
    (route) =>
      route.fulfill({
        json: {
          ...transaction(0),
          id: 201,
          has_acknowledged_bank_update: true,
          formatted_amount: "$450.00",
          transactions: [],
        },
      }),
  );
  await page.goto("/bank-accounts/101/reconciliations/51");
  await page.getByTestId("reconciliation-transaction-detail").click();
  await page.getByTestId("bank-update-view").click();
  await expect(drawer).toContainText("Kept as recorded");
  await expect(drawer).toContainText("+5.00 USD");
  await expect(drawer.getByTestId("bank-update-keep")).toHaveCount(0);
  await expect(drawer.getByTestId("bank-update-review")).toHaveCount(0);
  expect(requests).toHaveLength(1);
});
