import { expect, test, type Locator, type Page } from "@playwright/test";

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
      description: `Bank transfer ${index + 1}`,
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
  await expect(table.getByText("Bank transfer 1", { exact: true })).toBeVisible(
    {
      timeout: 30000,
    },
  );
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
