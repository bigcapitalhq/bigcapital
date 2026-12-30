import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";

const feedPaths = {
  uncategorized: "uncategorized/accounts/101",
  recognized: "recognized",
  excluded: "exclude",
  pending: "pending",
};
type BankFeed = keyof typeof feedPaths;

/**
 * Opens a bank feed with predictable transaction IDs and paginated results.
 */
async function openBankFeed(
  page: Page,
  count: number,
  feed: BankFeed = "uncategorized",
  description = "Bank transfer",
) {
  const requestedPages: number[] = [];
  const account = {
    id: 101,
    name: "Operating",
    account_type: "bank",
    currency_code: "USD",
  };
  let transactions = Array.from(
    { length: count },
    /**
     * Includes both payment directions and a recognized withdrawal.
     */
    (_, index) => ({
      ...(feed === "recognized"
        ? {
            uncategorized_transaction_id: 81 + index,
            bank_rule_name: "Acme rule",
          }
        : { id: 81 + index }),
      date: "2026-12-15",
      formatted_date: "12/15/2026",
      description: `${description} ${index + 1}`,
      payee: "Acme",
      reference_no: `RF-${index + 1}`,
      deposit: index === 0 ? 1123 : 0,
      withdrawal: index === 0 ? 0 : 29,
      formatted_deposit_amount: index === 0 ? "$1,123.00" : "",
      formatted_withdrawal_amount: index === 0 ? "" : "$29.00",
      pending: feed === "pending",
      is_recognized:
        feed === "recognized" || (feed === "uncategorized" && index === 1),
      assigned_category_formatted: "Other income",
      assigned_account_name: "Miscellaneous",
    }),
  );
  await page.route(
    "**/api/banking/accounts",
    /**
     * Supplies the account for the selector.
     */
    (route) => route.fulfill({ json: [account] }),
  );
  await page.route(
    "**/api/accounts/101",
    /**
     * Supplies the current account details.
     */
    (route) => route.fulfill({ json: account }),
  );
  await page.route(
    "**/api/banking/accounts/101/summary",
    /**
     * Reflects exclusions and restores in the tab counts.
     */
    (route) =>
      route.fulfill({
        json: {
          total_uncategorized_transactions:
            feed === "excluded" ? 0 : transactions.length,
          total_recognized_transactions:
            feed === "recognized" ? transactions.length : 0,
          total_excluded_transactions:
            feed === "excluded" ? transactions.length : 0,
          total_pending_transactions:
            feed === "pending" ? transactions.length : 1,
        },
      }),
  );
  await page.route(
    `**/api/banking/${feedPaths[feed]}*`,
    /**
     * Records each request and returns only its requested page.
     */
    (route) => {
      const query = new URL(route.request().url()).searchParams;
      const current = Number(query.get("page"));
      const size = Number(query.get("page_size"));
      requestedPages.push(current);
      return route.fulfill({
        json: {
          data: transactions.slice((current - 1) * size, current * size),
          pagination: {
            page: current,
            page_size: size,
            total: transactions.length,
          },
        },
      });
    },
  );
  await page.route(
    "**/api/banking/uncategorized/autofill*",
    /**
     * Prefills the categorization panel for the selected transactions.
     */
    (route) => route.fulfill({ json: { amount: 1123, date: "2026-12-15" } }),
  );
  await page.route(
    "**/api/banking/exclude/*",
    /**
     * Removes the requested IDs from the current feed on exclusion or restore.
     */
    (route) => {
      const method = feed === "excluded" ? "DELETE" : "PUT";
      if (route.request().method() !== method) {
        return route.fulfill({ status: 405 });
      }
      const id = new URL(route.request().url()).pathname.split("/").pop();
      const ids =
        id === "bulk" ? route.request().postDataJSON().ids : [Number(id)];
      transactions = transactions.filter(
        /**
         * Preserves transactions outside the exclusion or restore request.
         */
        (row) =>
          !ids.includes(
            "id" in row ? row.id : row.uncategorized_transaction_id,
          ),
      );
      return route.fulfill({ status: 204 });
    },
  );

  const filter = feed === "uncategorized" ? "" : `&uncategorizedFilter=${feed}`;
  await page.goto(
    `/bank-accounts/101/transactions?filter=uncategorized${filter}`,
  );
  await page.addStyleTag({
    content: '[class*="tsqd"] { pointer-events: none !important; }',
  });
  const card = page.getByTestId(`${feed}-transactions-card`);
  const table = card.locator(".table--finance");
  await expect(
    table.getByText(`${description} 1`, { exact: true }),
  ).toBeVisible({
    timeout: 30000,
  });
  const dataHeaders = table
    .locator(".bp6-table-column-header-cell")
    .filter({ hasText: /\S/ });
  return { card, table, dataHeaders, requestedPages };
}

/**
 * Reads each rendered column width in display order.
 */
function columnWidths(headers: Element[]) {
  const widths: number[] = [];
  for (const header of headers) {
    widths.push(header.getBoundingClientRect().width);
  }
  return widths;
}

/**
 * Measures the space between an element and the bottom of the viewport.
 */
function bottomGap(element: Element) {
  return window.innerHeight - element.getBoundingClientRect().bottom;
}

/**
 * Checks the card's outer margin and the grid's inset on a short bank feed.
 */
async function expectFeedToFillViewport(card: Locator) {
  const table = card.locator(".table--finance");
  await expect
    .poll(
      /**
       * Waits for the card to follow the viewport.
       */
      () => card.evaluate(bottomGap),
    )
    .toBeCloseTo(30, 0);
  await expect
    .poll(
      /**
       * Includes the card's bottom padding and border.
       */
      () => table.evaluate(bottomGap),
    )
    .toBeCloseTo(30 + 32, 0);
}

/**
 * Checks the finance header, ghost rows and formatted amounts on a short feed.
 */
async function expectFinanceTable(table: Locator) {
  const header = table.locator(".bp6-table-column-name-text").first();
  await expect(header).toHaveCSS("text-transform", "uppercase");
  await expect(header).toHaveCSS("font-size", "13px");
  await expect(header).toHaveCSS("font-weight", "500");
  await expect(header).toHaveCSS("letter-spacing", "1px");
  await expect(
    table.locator(".bp6-table-cell-ghost-row").first(),
  ).toBeVisible();
  await expect(table.getByText("$1,123.00")).toBeVisible();
}

test("the finance table keeps bulk exclusion separate from categorization", async ({
  page,
}) => {
  const { table, dataHeaders } = await openBankFeed(page, 3);
  await expectFinanceTable(table);
  await table.getByText("Recognized").hover();
  await expect(page.getByText("Miscellaneous", { exact: true })).toBeVisible();

  const exclude = page.getByRole("button", { name: "Exclude", exact: true });
  const aside = page.getByRole("tab", { name: "Categorize Transaction" });
  await table.locator(".bp6-table-row-selection-cell label").nth(1).click();
  await expect(exclude).toBeVisible();
  await expect(aside).toBeHidden();
  await exclude.click();
  await expect(table.getByText("Bank transfer 2")).toHaveCount(0);
  await expect(exclude).toBeHidden();

  await expect(dataHeaders).toHaveCount(7);
  const initialWidths = await dataHeaders.evaluateAll(columnWidths);
  await table.getByText("Bank transfer 1").click();
  await expect(aside).toBeVisible();
  expect(await dataHeaders.evaluateAll(columnWidths)).toEqual(initialWidths);
  await page.getByText("Multi Select", { exact: true }).click();
  const first = table.getByLabel("Categorize transaction 81");
  const last = table.getByLabel("Categorize transaction 83");
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  expect(await dataHeaders.evaluateAll(columnWidths)).toEqual(initialWidths);
  await expect(first).toBeChecked();
  await table.getByText("Bank transfer 3").click();
  await expect(last).toBeChecked();
  await last.press("Space");
  await expect(last).not.toBeChecked();
  await expect(first).toBeChecked();
  await expect(exclude).toBeHidden();

  await table.getByText("Bank transfer 3").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Categorize" }).click();
  await expect(first).not.toBeChecked();
  await expect(last).toBeChecked();
});

test("bulk exclusion uses only checked transactions still in the feed", async ({
  page,
}) => {
  const { table } = await openBankFeed(page, 3);
  const checkboxes = table.locator(".bp6-table-row-selection-cell label");
  await checkboxes.first().click();
  await checkboxes.last().click();
  await table.getByText("Bank transfer 1").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Exclude" }).click();
  await expect(table.getByText("Bank transfer 1")).toHaveCount(0);
  await expect(table.getByLabel("Select row 2")).toBeChecked();

  const bulk = page.getByRole("button", { name: "Exclude", exact: true });
  const request = page.waitForRequest("**/api/banking/exclude/bulk");
  await bulk.click();
  expect((await request).postDataJSON().ids).toEqual([83]);
  await expect(bulk).toBeHidden();
  await expect(table.getByTestId("uncategorized-transaction-row")).toHaveText([
    "Bank transfer 2",
  ]);
});

test("a short bank feed fills the viewport through resizing and exclusion of its last transaction", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const { card, table } = await openBankFeed(page, 1);
  await expectFeedToFillViewport(card);
  const ghostCells = table.locator(".bp6-table-cell-ghost-row");
  await expect(ghostCells.first()).toBeVisible();
  const initialCount = await ghostCells.count();
  await page.setViewportSize({ width: 1280, height: 960 });
  await expectFeedToFillViewport(card);
  await expect
    .poll(
      /**
       * Waits for the grid to fill the extra space with ghost cells.
       */
      () => ghostCells.count(),
    )
    .toBeGreaterThan(initialCount);

  await table.getByText("Bank transfer 1").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Exclude" }).click();
  await expect(
    page.getByText(
      "There are no uncategorized transactions in the current account.",
    ),
  ).toBeVisible();
  await expect(table.getByTestId("uncategorized-transaction-row")).toHaveCount(
    0,
  );
  await expectFeedToFillViewport(card);
});

test("applying a new date range clears the previous bulk selection", async ({
  page,
}) => {
  const { table, requestedPages } = await openBankFeed(page, 2);
  const bulk = page.getByRole("button", { name: "Exclude", exact: true });
  await table.locator(".bp6-table-row-selection-cell label").first().click();
  await expect(bulk).toBeVisible();
  await page.getByRole("button", { name: "Date Filter" }).click();
  await page.getByText("All dates", { exact: true }).click();
  await page.getByText("Today", { exact: true }).click();
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await expect
    .poll(
      /**
       * Waits for the newly filtered page to load.
       */
      () => requestedPages.length,
    )
    .toBe(2);
  await expect(table.getByLabel("Select row 1")).not.toBeChecked();
  await expect(bulk).toBeHidden();
});

test("switching feeds and going back keeps the active button and table in sync", async ({
  page,
}) => {
  const { card, table } = await openBankFeed(page, 1);
  const bulk = page.getByRole("button", { name: "Exclude", exact: true });
  await table.locator(".bp6-table-row-selection-cell label").first().click();
  await expect(bulk).toBeVisible();
  await page.route(
    /\/api\/banking\/(recognized|exclude|pending)\?/,
    /**
     * Keeps the other feeds empty to exercise their distinct empty states.
     */
    (route) =>
      route.fulfill({
        json: { data: [], pagination: { page: 1, page_size: 50, total: 0 } },
      }),
  );
  const recognized = page.getByRole("button", { name: /^Recognized \(/ });
  const excluded = page.getByRole("button", { name: "Excluded", exact: true });
  await recognized.click();
  const matches = page.getByTestId("recognized-transactions-card");
  await expect(matches.getByText(/no recognized transactions/i)).toBeVisible();
  await expectFeedToFillViewport(matches);
  await expect(bulk).toBeHidden();
  await excluded.click();
  await expect(excluded).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("excluded-transactions-card")).toBeVisible();
  await page.goBack();
  await expect(recognized).toHaveAttribute("aria-pressed", "true");
  await expect(matches).toBeVisible();
  await page.getByRole("button", { name: /^Pending \(/ }).click();
  const pending = page.getByTestId("pending-transactions-card");
  await expect(pending.getByText(/no pending transactions/i)).toBeVisible();
  await expectFeedToFillViewport(pending);
  await page.getByRole("button", { name: /^All \(/ }).click();
  await expect(card).toBeVisible();
  await expect(table.getByLabel("Select row 1")).not.toBeChecked();
  await expect(bulk).toBeHidden();
});

test("recognized transactions show their rule and open categorization without redistributing columns", async ({
  page,
}) => {
  const { card, table, dataHeaders } = await openBankFeed(
    page,
    1,
    "recognized",
  );
  await expectFinanceTable(table);
  await expectFeedToFillViewport(card);
  await expect(table.getByText("Other income")).toBeVisible();
  await expect(table.getByText("Miscellaneous")).toBeVisible();
  await expect(table.getByText("Acme rule")).toBeVisible();
  await expect(dataHeaders).toHaveCount(7);
  const initialWidths = await dataHeaders.evaluateAll(columnWidths);
  const row = table.getByTestId("recognized-transaction-row");
  await row.click();
  await expect(
    page.getByRole("tab", { name: "Categorize Transaction" }),
  ).toBeVisible();
  expect(await dataHeaders.evaluateAll(columnWidths)).toEqual(initialWidths);

  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Exclude" }).click();
  await expect(row).toHaveCount(0);
  await expect(card.getByText(/no recognized transactions/i)).toBeVisible();
});

test("excluded transactions support bulk and individual restore", async ({
  page,
}) => {
  const { card, table, dataHeaders } = await openBankFeed(page, 3, "excluded");
  await expectFinanceTable(table);
  await expectFeedToFillViewport(card);
  await expect(dataHeaders).toHaveCount(5);
  const initialWidths = await dataHeaders.evaluateAll(columnWidths);
  await page.setViewportSize({ width: 1500, height: 900 });
  await expectFeedToFillViewport(card);
  expect(await dataHeaders.evaluateAll(columnWidths)).toEqual(initialWidths);

  const checkboxes = table.locator(".bp6-table-row-selection-cell label");
  await checkboxes.nth(0).click();
  await checkboxes.nth(2).click();
  const unexclude = page.getByRole("button", {
    name: "Unexclude",
    exact: true,
  });
  await unexclude.click();
  const rows = table.getByTestId("excluded-transaction-row");
  await expect(rows).toHaveText(["Bank transfer 2"]);
  await expect(unexclude).toBeHidden();

  await rows.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Restore" }).click();
  await expect(rows).toHaveCount(0);
  await expect(card.getByText(/no excluded bank transactions/i)).toBeVisible();
  await expectFeedToFillViewport(card);
});

test("pending transactions keep fixed finance columns and remain read-only", async ({
  page,
}) => {
  const { card, table, dataHeaders } = await openBankFeed(page, 2, "pending");
  await expectFinanceTable(table);
  await expectFeedToFillViewport(card);
  await expect(dataHeaders).toHaveCount(6);
  await expect(table.getByText("Ref.#", { exact: true })).toBeVisible();
  await expect(table.getByText("RF-2", { exact: true })).toBeVisible();
  await expect(table.getByText("$29.00", { exact: true })).toBeVisible();
  const initialWidths = await dataHeaders.evaluateAll(columnWidths);
  await page.setViewportSize({ width: 1500, height: 900 });
  await expectFeedToFillViewport(card);
  expect(await dataHeaders.evaluateAll(columnWidths)).toEqual(initialWidths);

  await expect(table.locator(".bp6-table-row-selection-cell")).toHaveCount(0);
  const row = table.getByTestId("pending-transaction-row").first();
  await row.click();
  await expect(
    page.getByRole("tab", { name: "Categorize Transaction" }),
  ).toBeHidden();
  await row.click({ button: "right" });
  await expect(page.getByRole("menuitem")).toHaveCount(0);
});

for (const feed of [
  "uncategorized",
  "recognized",
  "excluded",
  "pending",
] as const) {
  test(`scrolling the virtualized ${feed} bank feed loads the next page under the sticky header`, async ({
    page,
  }) => {
    const { table, requestedPages } = await openBankFeed(page, 51, feed);
    const rows = table.getByTestId(`${feed}-transaction-row`);
    await table.getByText("Bank transfer 1", { exact: true }).hover();
    expect(requestedPages).toEqual([1]);
    await page.mouse.wheel(0, 3000);
    await expect(table.getByText("Bank transfer 51")).toBeVisible();
    expect(requestedPages).toEqual([1, 2]);
    await expect(rows.first()).not.toHaveText("Bank transfer 1");
    await expect(
      table.getByText("Description", { exact: true }),
    ).toBeInViewport();
  });
}

const suggestionPath = "**/api/banking/categorization-suggestions";
const suggestionFeature = "bank_categorization_suggestions";
const historySuggestion = {
  status: "suggested",
  suggestion_id: 31,
  source: "history",
  transaction_type: "other_expense",
  credit_account_id: 205,
  history_count: 4,
};

/** Sets up the review panel with a chart of accounts and captures every posting locally. */
async function openSuggestionFeed(
  page: Page,
  access: "enabled" | "disabled" | "read-only" = "enabled",
) {
  await page.route(
    "**/api/dashboard/boot",
    /** Enables the switch and permissions independently of the test tenant's settings. */
    async (route) => {
      const response = await route.fetch();
      const boot = await response.json();
      await route.fulfill({
        response,
        json: {
          ...boot,
          abilities:
            access === "read-only"
              ? [{ action: "View", subject: "Cashflow" }]
              : boot.abilities,
          features: [
            ...boot.features,
            { name: suggestionFeature, is_accessible: access !== "disabled" },
          ],
        },
      });
    },
  );
  await page.route(
    "**/api/accounts",
    /** Supplies distinct accounts for income, expense corrections and equity. */
    (route) =>
      route.fulfill({
        json: [
          { id: 101, name: "Operating", account_root_type: "asset" },
          { id: 204, name: "Service income", account_root_type: "income" },
          {
            id: 205,
            name: "Software subscriptions",
            account_root_type: "expense",
          },
          { id: 206, name: "Office expenses", account_root_type: "expense" },
          { id: 207, name: "Owner capital", account_root_type: "equity" },
        ].map(
          /** Give the account menu its top-level indentation. */
          (account) => ({ ...account, account_level: 1 }),
        ),
      }),
  );
  const requests: unknown[] = [];
  const bookings: unknown[] = [];
  await page.route(
    suggestionPath,
    /** Returns an AI result for deposits and a history result for withdrawals. */
    (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      return route.fulfill({
        json:
          body.uncategorized_transaction_id === 81
            ? {
                status: "suggested",
                suggestion_id: 30,
                source: "ai",
                transaction_type: "other_income",
                credit_account_id: 204,
              }
            : historySuggestion,
      });
    },
  );
  await page.route(
    "**/api/banking/categorize",
    /** Records saves without touching the ledger. */
    (route) => {
      bookings.push(route.request().postDataJSON());
      return route.fulfill({ status: 204 });
    },
  );
  const { table } = await openBankFeed(
    page,
    3,
    "uncategorized",
    "Acme renewal",
  );
  await page.route(
    "**/api/banking/uncategorized/autofill*",
    /** Preserves the rule assignment for the second transaction. */
    (route) => {
      const ids = new URL(route.request().url()).searchParams.getAll(
        "uncategorized_transaction_ids",
      );
      const deposit = ids[0] === "81";
      const isRecognized = ids[0] === "82";
      return route.fulfill({
        json: {
          date: "2026-12-15",
          debit_account_id: 101,
          reference_no: "Ref-99",
          amount: deposit ? 1123 : -29,
          formatted_amount: deposit ? "$1,123.00" : "$29.00",
          is_deposit_transaction: deposit,
          is_recognized: isRecognized,
          transaction_type: deposit ? "other_income" : "other_expense",
          credit_account_id: isRecognized ? 206 : null,
        },
      });
    },
  );
  const suggest = page.getByRole("button", { name: "Suggest category" });
  const apply = page.getByRole("button", { name: "Use suggestion" });
  const save = page.getByRole("button", { name: "Save", exact: true });
  return { table, requests, bookings, suggest, apply, save };
}

/** Confirms the switch is off by default and explains what can leave the organization. */
test("bank category suggestions require an explicit opt-in", async ({
  page,
}) => {
  await page.route(
    "**/api/settings",
    /** Isolates setting writes from the shared test workspace. */
    (route) =>
      route.request().method() === "PUT"
        ? route.fulfill({ status: 204 })
        : route.fulfill({ json: [] }),
  );
  await page.goto("/preferences/features");
  const toggle = page.getByRole("checkbox", {
    name: "Bank transaction suggestions",
  });
  await expect(toggle).toBeEnabled({ timeout: 30000 });
  await expect(toggle).not.toBeChecked();
  await expect(
    page.getByText(/redacted payee or description.*external AI provider/),
  ).toBeVisible();
  await page.getByText("Bank transaction suggestions", { exact: true }).click();
  await expect(toggle).toBeChecked();
  const saved = page.waitForRequest(
    /** Collects only the save action, ignoring settings reloads. */
    (request) =>
      request.url().endsWith("/api/settings") && request.method() === "PUT",
  );
  await page.getByRole("button", { name: "Save", exact: true }).click();
  expect((await saved).postDataJSON().options).toContainEqual({
    group: "features",
    key: suggestionFeature,
    value: true,
  });
});

for (const mode of ["disabled", "read-only"] as const) {
  /** Keeps suggestions hidden unless the organization and the user are both eligible. */
  test(`bank category suggestions stay hidden for ${mode} access`, async ({
    page,
  }) => {
    const { table, suggest, requests } = await openSuggestionFeed(page, mode);
    await table.getByText("Acme renewal 1").click();
    await expect(
      page.getByText("Income Account", { exact: true }),
    ).toBeVisible();
    await expect(suggest).toHaveCount(0);
    expect(requests).toEqual([]);
  });
}

/** Checks rule precedence, multi-selection, explicit application and edits before saving. */
test("bank category suggestions from history post only the reviewed expense", async ({
  page,
}) => {
  const { table, suggest, apply, save, requests, bookings } =
    await openSuggestionFeed(page);
  await table.getByText("Acme renewal 2").click();
  await expect(
    page.getByRole("button", { name: "Office expenses" }),
  ).toBeVisible();
  await expect(suggest).toHaveCount(0);
  await page.getByText("Multi Select", { exact: true }).click();
  await table.getByText("Acme renewal 3").click();
  await expect(
    page.getByText("Expense Account", { exact: true }),
  ).toBeVisible();
  await expect(suggest).toHaveCount(0);
  await table.getByLabel("Categorize transaction 82").press("Space");
  await expect(suggest).toBeVisible();
  expect(requests).toEqual([]);
  await page.locator('textarea[name="description"]').fill("Team plan");
  await suggest.click();
  await expect(page.getByText("From history", { exact: true })).toBeVisible();
  await expect(page.getByText(/4 previous transactions/)).toBeVisible();
  await expect(
    page.getByText("Other expense → Software subscriptions"),
  ).toBeVisible();
  expect(requests).toEqual([{ uncategorized_transaction_id: 83 }]);
  const selected = page.getByRole("button", { name: "Software subscriptions" });
  await expect(selected).toHaveCount(0);
  await apply.click();
  await selected.click();
  await page.getByText("Office expenses", { exact: true }).click();
  await expect(page.locator('textarea[name="description"]')).toHaveValue(
    "Team plan",
  );
  expect(bookings).toEqual([]);
  await save.click();
  await expect(save).toBeHidden();
  expect(bookings).toEqual([
    expect.objectContaining({
      uncategorized_transaction_ids: [83],
      transaction_type: "other_expense",
      credit_account_id: 206,
      suggestion_id: 31,
      description: "Team plan",
      reference_no: "Ref-99",
      date: "2026-12-15",
    }),
  ]);
});

/** Makes a dismissal explicit and leaves the form available for manual entry. */
test("bank category suggestions from AI can be dismissed without posting", async ({
  page,
}) => {
  const { table, suggest, bookings } = await openSuggestionFeed(page);
  const dismissPath = `${suggestionPath}/30/dismiss`;
  await page.route(
    dismissPath,
    /** Acknowledges the dismissal without changing the bank feed. */
    (route) => route.fulfill({ status: 204 }),
  );
  await table.getByText("Acme renewal 1").click();
  await suggest.click();
  await expect(page.getByText("AI suggestion", { exact: true })).toBeVisible();
  await expect(page.getByText("Other income → Service income")).toBeVisible();
  await expect(
    page.getByText(/Based on the transaction description/),
  ).toBeVisible();
  const dismissal = page.waitForRequest(dismissPath);
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  expect((await dismissal).method()).toBe("POST");
  await expect(page.getByText("Suggestion dismissed.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Select an item ..." }),
  ).toBeEnabled();
  expect(bookings).toEqual([]);
});

/** Separates a manual owner contribution from an income suggestion. */
test("changing the transaction type detaches the bank category suggestion", async ({
  page,
}) => {
  const { table, suggest, apply, save, bookings } =
    await openSuggestionFeed(page);
  await table.getByText("Acme renewal 1").click();
  await suggest.click();
  await apply.click();
  await expect(
    page.getByRole("button", { name: "Service income" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Other income" }).click();
  await page.getByText("Owner contribution", { exact: true }).click();
  await page.getByRole("button", { name: "Select an item ..." }).click();
  await page.getByText("Owner capital", { exact: true }).click();
  await save.click();
  await expect(save).toBeHidden();
  expect(bookings).toHaveLength(1);
  expect(bookings[0]).toMatchObject({
    transaction_type: "owner_contribution",
    credit_account_id: 207,
  });
  expect(bookings[0]).not.toHaveProperty("suggestion_id");
});

/** Routes a possible duplicate to Matching without creating a match or a cashflow. */
test("bank category suggestions can direct users to review a match", async ({
  page,
}) => {
  const { table, suggest, bookings } = await openSuggestionFeed(page);
  await page.route(
    suggestionPath,
    /** Flags the transaction as a possible duplicate. */
    (route) => route.fulfill({ json: { status: "review_match" } }),
  );
  await page.route(
    "**/api/banking/matching/matched*",
    /** Returns the existing invoice for review. */
    (route) =>
      route.fulfill({
        json: {
          total_pending: 1123,
          perfect_matches: [
            {
              transsaction_type_formatted: "Invoice",
              amount_formatted: "$1,123.00",
              reference_type: "SaleInvoice",
              reference_id: 4,
            },
          ],
        },
      }),
  );
  await table.getByText("Acme renewal 1").click();
  await suggest.click();
  await page.getByRole("button", { name: "Review match" }).click();
  await expect(
    page.getByRole("tab", { name: "Matching Transaction" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Invoice for $1,123.00")).toBeVisible();
  expect(bookings).toEqual([]);
});

/** Allows a failed request to be retried or bypassed by posting a manual selection. */
test("bank category suggestions leave manual entry available during an outage", async ({
  page,
}) => {
  const { table, suggest, save, bookings } = await openSuggestionFeed(page);
  await page.route(
    suggestionPath,
    /** Simulates an unavailable classifier without contacting an AI service. */
    (route) => route.fulfill({ status: 503, json: { message: "Unavailable" } }),
  );
  await table.getByText("Acme renewal 3").click();
  await suggest.click();
  await expect(page.getByText(/Couldn’t get a suggestion/)).toBeVisible();
  await expect(suggest).toBeEnabled();
  await page.getByRole("button", { name: "Select an item ..." }).click();
  await page.getByText("Office expenses", { exact: true }).click();
  await save.click();
  await expect(save).toBeHidden();
  expect(bookings).toHaveLength(1);
  expect(bookings[0]).not.toHaveProperty("suggestion_id");
});

/** Verifies that a delayed response cannot populate or lock a newly selected row. */
test("late bank category suggestions leave the next row untouched", async ({
  page,
}) => {
  const { table, suggest, apply, bookings } = await openSuggestionFeed(page);
  const pending = Promise.withResolvers<Route>();
  await page.route(suggestionPath, pending.resolve, { times: 1 });
  await table.getByText("Acme renewal 3").click();
  await suggest.click();
  const route = await pending.promise;
  const description = page.locator('textarea[name="description"]');
  await description.fill("Still editable");
  await table.getByText("Acme renewal 1").click();
  await expect(page.getByText("Income Account", { exact: true })).toBeVisible();
  await description.fill("New row");
  const response = page.waitForResponse(suggestionPath);
  await route.fulfill({ json: historySuggestion });
  await (await response).finished();
  await expect(description).toHaveValue("New row");
  await expect(apply).toHaveCount(0);
  await expect(suggest).toBeEnabled();
  await page.route(
    suggestionPath,
    /** Declines to classify an ambiguous transaction. */
    (request) => request.fulfill({ json: { status: "unavailable" } }),
  );
  await suggest.click();
  await expect(
    page.getByText(/No suggestion for this transaction/),
  ).toBeVisible();
  await expect(description).toHaveValue("New row");
  expect(bookings).toEqual([]);
});

/** Refreshes the panel when the bank feed changed between applying and saving. */
test("stale bank category suggestions cannot be submitted again", async ({
  page,
}) => {
  const { table, suggest, apply, save } = await openSuggestionFeed(page);
  await page.route(
    "**/api/banking/categorize",
    /** Rejects an expired suggestion. */
    (route) => route.fulfill({ status: 409, json: { message: "Stale" } }),
  );
  await table.getByText("Acme renewal 3").click();
  await suggest.click();
  await apply.click();
  const refresh = page.waitForRequest("**/api/banking/uncategorized/autofill*");
  await save.click();
  await refresh;
  await expect(page.getByText(/This suggestion is out of date/)).toBeVisible();
  await expect(suggest).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Software subscriptions" }),
  ).toHaveCount(0);
});
