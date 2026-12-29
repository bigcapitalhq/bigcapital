import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { fetchAccounts, readApiAuth } from "./_api";

const apiBase = process.env.PLAYWRIGHT_TEST_API_URL || "http://localhost:3000";
const image = readFileSync(
  resolve(__dirname, "../packages/webapp/public/logo192.png"),
);
const file = { name: "statement.png", mimeType: "image/png", buffer: image };

interface PostRequest {
  revision: number;
  confirmed_duplicate_row_ids?: number[];
}

/** Model an unreadable withdrawal and a deposit already present in the bank feed. */
function review(revision: number) {
  const corrected = revision === 2;
  const issues = corrected ? [] : ["MISSING_AMOUNT"];
  const cells = {
    date: "2026-01-12",
    reference_no: null,
    deposit: null,
    withdrawal: null,
    credit: null,
    debit: null,
    amount: null,
    balance: null,
  };
  const common = {
    date: cells.date,
    reference_no: null,
    balance: null,
    confidence: null,
    page_number: 1,
    is_excluded: false,
    warnings: [],
  };
  return {
    revision,
    rows: [
      {
        ...common,
        id: 41,
        row_index: 0,
        description: corrected ? "Wire service fee" : "Wire transfer",
        amount: corrected ? -12.5 : null,
        raw_data: { ...cells, description: "Wire transfer" },
        issues,
        validation_errors: issues,
        is_selected: true,
        is_duplicate: false,
        duplicate_reasons: [],
      },
      {
        ...common,
        id: 42,
        row_index: 1,
        description: "Customer payment",
        amount: 100,
        raw_data: { ...cells, description: "Customer payment", deposit: "100" },
        issues: [],
        validation_errors: [],
        is_selected: false,
        is_duplicate: true,
        duplicate_reasons: ["EXISTING_TRANSACTION"],
      },
    ],
    summary: {
      total_deposits: 0,
      total_withdrawals: corrected ? 12.5 : 0,
      selected_count: 1,
      skipped_count: 1,
      duplicate_count: 1,
      balance_difference: corrected ? 0 : null,
      errors: corrected ? [] : ["INVALID_ROWS"],
      warnings: [],
      can_post: corrected,
    },
  };
}

/** Use a real seeded account and intercept only its private OCR requests. */
async function mockStatement(
  page: Page,
  start: "upload" | "resume" | "failed" | "scanning",
) {
  const accounts = await fetchAccounts(apiBase, readApiAuth());
  const account = accounts.find(
    /** Use the same active bank in fresh and reused organizations. */
    ({ name }) => name === "Bank Account",
  );
  if (!account) throw new Error("Seeded bank account is missing");

  const { id: accountId } = account;
  const bank = `/bank-accounts/${accountId}`;
  const endpoint = `/api/banking/accounts/${accountId}/statement-imports`;
  const uploads: string[] = [];
  const edits: unknown[] = [];
  const posts: PostRequest[] = [];
  let revision = start === "resume" ? 2 : 1;
  let status =
    start === "resume" ? "ready" : start === "upload" ? "queued" : start;

  /** Complete a background scan while the user is back in the bank feed. */
  function finishScan() {
    status = "ready";
  }

  /** Expose the latest scan state to both the detail and history queries. */
  function draft() {
    return {
      id: 17,
      account_id: accountId,
      file_name: file.name,
      status,
      revision,
      is_repeated_file: false,
      row_count: status === "ready" ? 2 : 0,
      bank_name: "Test Bank",
      currency_code: "AED",
      statement_start_date: "2026-01-01",
      statement_end_date: "2026-01-31",
      opening_balance: 200,
      closing_balance: 287.5,
      batch: null,
      posted_at: null,
      posted_count: 0,
      error_code: status === "failed" ? "SAVE_SCAN_FAILED" : null,
      error_message:
        status === "failed"
          ? "Could not save the extracted statement. Retry the scan."
          : null,
      usage: null,
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    };
  }

  await page.route(
    new RegExp(`${endpoint}(?:/|\\?|$)`),
    /** Advance the scan on each poll and return the saved review after an edit. */
    (route) => {
      const request = route.request();
      const path =
        new URL(request.url()).pathname.slice(endpoint.length) || "/";
      switch (`${request.method()} ${path}`) {
        case "GET /":
          return route.fulfill({
            json:
              status !== "cancelled" && (uploads.length || start !== "upload")
                ? [draft()]
                : [],
          });
        case "POST /":
          uploads.push(request.postDataBuffer()!.toString("latin1"));
          return route.fulfill({ status: 202, json: draft() });
        case "GET /17":
          if (status === "scanning" && start !== "scanning") finishScan();
          else if (status === "queued") status = "scanning";
          return route.fulfill({ json: draft() });
        case "POST /17/retry":
          status = "scanning";
          return route.fulfill({ status: 202, json: draft() });
        case "DELETE /17":
          status = "cancelled";
          return route.fulfill({ status: 204 });
        case "GET /17/document":
          return route.fulfill({ contentType: file.mimeType, body: image });
        case "GET /17/rows":
          return route.fulfill({ json: review(revision) });
        case "PATCH /17/rows":
          edits.push(request.postDataJSON());
          revision++;
          return route.fulfill({ json: review(revision) });
        case "POST /17/post": {
          const body: PostRequest = request.postDataJSON();
          posts.push(body);
          const includeDuplicate =
            body.confirmed_duplicate_row_ids?.includes(42);
          const transactions = [{ row_id: 41, transaction_id: 81 }];
          if (includeDuplicate) {
            transactions.push({ row_id: 42, transaction_id: 82 });
          }
          return route.fulfill({
            json: {
              id: 17,
              account_id: accountId,
              revision,
              status: "posted",
              batch: "statement-17",
              posted_at: new Date().toISOString(),
              posted_count: transactions.length,
              skipped_count: 2 - transactions.length,
              total_deposits: includeDuplicate ? 100 : 0,
              total_withdrawals: 12.5,
              transactions,
            },
          });
        }
        default:
          throw new Error(
            `Unexpected OCR request: ${request.method()} ${path}`,
          );
      }
    },
  );
  return { bank, uploads, edits, posts, finishScan };
}

/** Scope import controls to the drawer while the bank feed remains mounted. */
function statementDrawer(page: Page) {
  return page.getByRole("dialog", {
    name: "AI Bank statement import",
    exact: true,
  });
}

/** Open the uploader from the bank feed without navigating to another page. */
async function openStatementDrawer(page: Page) {
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByText("AI scan bank statement", { exact: true }).click();
  const drawer = statementDrawer(page);
  await expect(drawer.locator('[aria-current="step"]')).toContainText("Upload");
  return drawer;
}

/** Confirm the reviewed selection and return to this account's uncategorized feed. */
async function postStatement(page: Page, bank: string) {
  const drawer = statementDrawer(page);
  const totals = drawer.getByText("Net change", { exact: true });
  await expect(totals).toHaveCount(0);
  await drawer.getByRole("button", { name: "Continue to post" }).click();
  await expect(drawer.locator('[aria-current="step"]')).toContainText("Post");
  await expect(totals).toBeVisible();
  await expect(drawer.getByText("Test Bank", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(`${bank}/transactions?filter=all`);
  await drawer.getByRole("button", { name: "Post transactions" }).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(`${bank}/transactions?filter=uncategorized`);
}

/** Keep upload actions available while scrolling through recent statements. */
test("keeps the upload footer in place and cancels without scanning", async ({
  page,
}) => {
  const { bank, uploads } = await mockStatement(page, "resume");
  const feed = `${bank}/transactions?filter=all`;
  await page.setViewportSize({ width: 1600, height: 380 });
  await page.goto(feed);
  const drawer = await openStatementDrawer(page);
  await expect(drawer.getByText("Upload a bank statement")).toHaveCount(0);
  await expect(
    drawer.getByText("Scanning sends your document to LlamaCloud"),
  ).toBeVisible();
  await drawer.getByTestId("statement-file").setInputFiles(file);
  const footer = drawer.locator("footer");
  const scan = footer.getByRole("button", { name: "Scan statement" });
  const cancel = footer.getByRole("button", { name: "Cancel" });
  const resume = drawer.getByRole("button", { name: "Resume" });
  await expect(scan).toBeEnabled();
  await expect(footer).toBeInViewport({ ratio: 1 });
  await expect(resume).toBeVisible();
  await expect(resume).not.toBeInViewport();
  await resume.scrollIntoViewIfNeeded();
  await expect(resume).toBeInViewport();
  await expect(footer).toBeInViewport({ ratio: 1 });
  const bottomGap = await footer.evaluate(
    /** Check the footer against the viewport independently of its height. */
    (element) =>
      Math.abs(window.innerHeight - element.getBoundingClientRect().bottom),
  );
  expect(bottomGap).toBeLessThan(2);
  await cancel.click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(feed);
  expect(uploads).toHaveLength(0);
});

/** Verify the upload, validation, signed correction and default duplicate exclusion. */
test("reviews a scanned statement before posting the corrected withdrawal", async ({
  page,
}) => {
  const { bank, uploads, edits, posts } = await mockStatement(page, "upload");
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`${bank}/transactions?filter=all`);
  const drawer = await openStatementDrawer(page);
  await expect(page).toHaveURL(`${bank}/transactions?filter=all`);
  await expect
    .poll(
      /** Wait for the slide-in animation to finish at the right edge of the feed. */
      () =>
        drawer.evaluate(
          /** Leave part of the feed exposed along the left side. */
          (element) => {
            const { left, right } = element.getBoundingClientRect();
            return left > 0 && Math.abs(window.innerWidth - right) < 2;
          },
        ),
    )
    .toBe(true);
  await drawer.getByTestId("statement-file").setInputFiles({
    name: "statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("date,amount"),
  });
  await expect(
    drawer.getByRole("button", { name: "Scan statement" }),
  ).toBeDisabled();
  await expect(drawer.getByRole("alert")).toContainText("PDF, JPG or PNG");
  await drawer.getByTestId("statement-file").setInputFiles(file);
  await drawer.getByRole("button", { name: "Scan statement" }).click();
  await expect(drawer.locator('[aria-current="step"]')).toContainText("Scan");
  await expect(page).toHaveURL(`${bank}/transactions?filter=all`);
  expect(uploads).toHaveLength(1);
  expect(uploads[0]).toContain('name="file"; filename="statement.png"');
  expect(uploads[0]).toContain("Content-Type: image/png");

  const first = drawer.getByTestId("statement-row-41");
  const duplicate = drawer.getByRole("checkbox", {
    name: "Confirm and include duplicate row 2",
  });
  await expect(first).toContainText("Wire transfer", { timeout: 15_000 });
  await expect(drawer.locator('[aria-current="step"]')).toContainText("Review");
  await expect(drawer).not.toContainText(file.name);
  await expect(drawer).not.toContainText(
    /Test Bank|2026-01-01|Opening balance|Closing balance|Possible duplicates are skipped/,
  );
  await expect(page).toHaveURL(`${bank}/transactions?filter=all`);
  await expect(duplicate).not.toBeChecked();
  await drawer.getByRole("button", { name: "View original" }).click();
  const original = drawer.getByRole("img", { name: file.name });
  await expect(original).toHaveAttribute("src", /^blob:/);
  const edit = drawer.getByRole("button", { name: "Edit row 1" });
  const withdrawal = drawer.getByLabel("Withdrawal", { exact: true });
  await edit.click();
  await withdrawal.fill("30.00");
  const close = drawer.getByRole("button", { name: "Close", exact: true });
  await expect(close).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(withdrawal).toHaveValue("30.00");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(drawer.getByRole("button", { name: "Save row" })).toBeInViewport(
    {
      ratio: 1,
    },
  );
  await expect(original).toBeVisible();
  await drawer.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(withdrawal).toBeHidden();
  await expect(close).toBeEnabled();
  await expect(
    drawer.getByText("Missing amount", { exact: true }),
  ).toBeVisible();
  expect(edits).toHaveLength(0);
  await drawer.getByRole("button", { name: "Close document" }).click();
  await expect(original).toHaveCount(0);
  await expect(
    drawer.getByRole("button", { name: "Continue to post" }),
  ).toBeDisabled();
  await edit.click();
  await expect(withdrawal).toHaveValue("");
  await drawer
    .getByLabel("Description", { exact: true })
    .fill("Wire service fee");
  await withdrawal.fill("12.50");
  await drawer.getByRole("button", { name: "Save row" }).click();
  await expect(first).toContainText("Wire service fee");
  expect(edits).toMatchObject([
    {
      revision: 1,
      rows: [{ id: 41, description: "Wire service fee", amount: -12.5 }],
    },
  ]);
  await expect(duplicate).not.toBeChecked();
  expect(posts).toHaveLength(0);
  await postStatement(page, bank);
  expect(posts).toMatchObject([{ revision: 2 }]);
  expect(posts[0].confirmed_duplicate_row_ids ?? []).toEqual([]);
});

/** Keep the feed's filters and the saved draft when the drawer is dismissed. */
test("leaves an active scan and resumes it from the same bank feed", async ({
  page,
}) => {
  const { bank, uploads, posts, finishScan } = await mockStatement(
    page,
    "scanning",
  );
  const feed = `${bank}/transactions?filter=uncategorized&uncategorizedFilter=excluded`;
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(feed);
  const drawer = await openStatementDrawer(page);
  const resume = drawer.getByRole("button", { name: "Resume", exact: true });
  await resume.click();
  await expect(drawer.locator('[aria-current="step"]')).toContainText("Scan");
  await drawer.getByRole("button", { name: "Leave and resume later" }).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(feed);

  finishScan();
  await openStatementDrawer(page);
  await resume.click();
  await expect(drawer.getByTestId("statement-row-41")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(feed);

  await openStatementDrawer(page);
  await resume.click();
  await expect(drawer.getByTestId("statement-row-41")).toBeVisible();
  await drawer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(feed);
  expect(uploads).toHaveLength(0);
  expect(posts).toHaveLength(0);
});

/** Explain an empty selection on the disabled action for mouse and keyboard users. */
test("explains why continuing is disabled until a transaction is selected", async ({
  page,
}) => {
  const { bank } = await mockStatement(page, "resume");
  const draft = review(2);
  const [fee, duplicate] = draft.rows;
  await page.route(
    "**/statement-imports/17/rows",
    /** Leave only an unconfirmed duplicate available for selection. */
    (route) =>
      route.fulfill({
        json: {
          ...draft,
          rows: [{ ...fee, is_selected: false, is_excluded: true }, duplicate],
          summary: {
            ...draft.summary,
            total_withdrawals: 0,
            selected_count: 0,
            skipped_count: 2,
            errors: ["NO_SELECTED_ROWS"],
            can_post: false,
          },
        },
      }),
  );
  await page.goto(`${bank}/statement-imports/17`);
  const drawer = statementDrawer(page);
  const next = drawer.getByRole("button", { name: "Continue to post" });
  const leave = drawer.getByRole("button", { name: "Leave and resume later" });
  const hint = page.getByText("Select at least one transaction to post.", {
    exact: true,
  });
  await expect(next).toBeDisabled();
  await expect(hint).toBeHidden();
  await next.hover();
  await expect(hint).toBeVisible();
  await leave.hover();
  await expect(hint).toBeHidden();
  await leave.press("Tab");
  await expect(hint).toBeVisible();

  await drawer
    .getByRole("checkbox", { name: "Confirm and include duplicate row 2" })
    .press("Space");
  await expect(next).toBeEnabled();
  await next.hover();
  await expect(hint).toBeHidden();
  await next.click();
  await expect(drawer.locator('[aria-current="step"]')).toContainText("Post");
});

/** Keep a duplicate confirmed when switching from filtered results back to all rows. */
test("resumes a saved statement and includes a confirmed duplicate", async ({
  page,
}) => {
  const { bank, uploads, posts } = await mockStatement(page, "resume");
  await page.goto(`${bank}/statement-imports/17`);
  const drawer = statementDrawer(page);
  const row = drawer.getByTestId("statement-row-42");
  await expect(row).toContainText("Customer payment", { timeout: 30_000 });
  await expect(page).toHaveURL(`${bank}/transactions?filter=all`);
  const fee = drawer.getByText("Wire service fee", { exact: true });
  await expect(fee).toBeVisible();
  await drawer.getByRole("button", { name: "Add row" }).click();
  await drawer.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(drawer.getByRole("button", { name: "Save row" })).toBeHidden();
  await drawer.getByRole("button", { name: "Duplicates" }).click();
  await expect(fee).toBeHidden();
  await expect(
    drawer.getByText("Possible duplicate", { exact: true }),
  ).toBeVisible();
  const duplicate = page.getByRole("checkbox", {
    name: "Confirm and include duplicate row 2",
  });
  await expect(duplicate).not.toBeChecked();
  await drawer.locator("label").filter({ has: duplicate }).click();
  await expect(duplicate).toBeChecked();
  await drawer.getByRole("button", { name: "All rows" }).click();
  await expect(fee).toBeVisible();
  await expect(duplicate).toBeChecked();
  await postStatement(page, bank);
  expect(uploads).toHaveLength(0);
  expect(posts).toEqual([{ revision: 2, confirmed_duplicate_row_ids: [42] }]);
});

/** Keep long OCR values readable without letting them spill into nearby columns. */
test("truncates long statement values with a separate reference column", async ({
  page,
}) => {
  const { bank } = await mockStatement(page, "resume");
  const draft = review(2);
  const [first, second] = draft.rows;
  const description = "Incoming international wire transfer ".repeat(5).trim();
  const reference = "BANK-REF-0123456789".repeat(6);
  const rawDate = "Monday, January 12, 2026 (posting date)";
  const row = {
    ...first,
    description,
    reference_no: reference,
    date: null,
    amount: -1234567890.123,
    raw_data: { ...first.raw_data, date: rawDate },
  };
  await page.route(
    "**/statement-imports/17/rows",
    /** Return long text and amounts that need more space than the split view provides. */
    (route) =>
      route.fulfill({
        json: { ...draft, rows: [row, { ...second, amount: 9876543210.987 }] },
      }),
  );
  await page.goto(`${bank}/statement-imports/17`);
  const drawer = statementDrawer(page);
  const table = drawer.getByTestId("statement-table");
  await drawer.getByRole("button", { name: "View original" }).click();
  await expect(drawer.getByRole("img", { name: file.name })).toBeVisible();

  /** Check actual overflow in the rendered cell and return its text color. */
  async function checkOverflow(value: string) {
    const text = table.getByText(value, { exact: true });
    await expect(text).toHaveCSS("white-space", "nowrap");
    await expect(text).toHaveCSS("text-overflow", "ellipsis");
    await expect(table.getByTitle(value)).toBeVisible();
    const { clipped, color } = await text.evaluate(
      /** Verify that the browser is clipping the full value to a narrower cell. */
      (element) => ({
        clipped: element.scrollWidth > element.clientWidth,
        color: getComputedStyle(element).color,
      }),
    );
    expect(clipped).toBe(true);
    return color;
  }

  await expect(table.getByText("Reference", { exact: true })).toBeVisible();
  await expect(table.getByTestId("statement-row-41")).toHaveText(description);
  await checkOverflow(description);
  const dateColor = await checkOverflow(rawDate);
  expect(await checkOverflow(reference)).toBe(dateColor);
  await checkOverflow("1,234,567,890.123");
  await checkOverflow("9,876,543,210.987");
});

/** Keep the drawer fixed and preserve an unfinished correction when the grid recycles rows. */
test("keeps unsaved changes when scrolling through a long statement", async ({
  page,
}) => {
  const { bank, edits } = await mockStatement(page, "resume");
  const draft = review(2);
  const rows = Array.from(
    { length: 175 },
    /** Give each entry its own persistent ID and source row number. */
    (_, index) => ({
      ...draft.rows[0],
      id: 1000 + index,
      row_index: index,
      description: `Transfer ${index + 1}`,
    }),
  );
  await page.route(
    "**/statement-imports/17/rows",
    /** Supply enough transactions to scroll past the grid's rendering buffer. */
    (route) => route.fulfill({ json: { ...draft, rows } }),
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`${bank}/statement-imports/17`);
  const drawer = statementDrawer(page);
  const table = drawer.getByTestId("statement-table");
  const first = drawer.getByTestId("statement-row-1000");
  const withdrawal = drawer.getByLabel("Withdrawal", { exact: true });
  const heading = drawer.getByRole("heading", { name: "Review transactions" });
  const next = drawer.getByRole("button", { name: "Continue to post" });
  const leave = drawer.getByRole("button", { name: "Leave and resume later" });

  /** Check the available scroll range and both ends of the review without scrolling them into view. */
  async function expectFixedReview() {
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect(leave).toBeInViewport({ ratio: 1 });
    await expect(next).toBeInViewport({ ratio: 1 });
    const overflow = await drawer.locator(".bp6-drawer-body").evaluate(
      /** Measure any vertical content that extends beyond the drawer body. */
      (body) => body.scrollHeight - body.clientHeight,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  }

  await expect(first).toBeVisible();
  await expect(first).toHaveCSS("height", "34px");
  await expect(next).toBeEnabled();
  await expectFixedReview();
  await drawer.getByRole("button", { name: "View original" }).click();
  await expect(drawer.getByRole("img", { name: file.name })).toBeVisible();
  await drawer.getByRole("button", { name: "Edit row 1", exact: true }).click();
  await withdrawal.fill("30.00");
  await expect(next).toBeDisabled();
  await expectFixedReview();
  await table.evaluate(
    /** Move far enough to unmount the first row and its editor. */
    (element) => element.scrollTo(0, element.scrollHeight),
  );
  await expect(drawer.getByTestId("statement-row-1174")).toBeInViewport();
  await expect(withdrawal).toHaveCount(0);
  await expectFixedReview();
  await table.evaluate(
    /** Bring the saved row and its unsaved correction back into view. */
    (element) => element.scrollTo(0, 0),
  );
  await expect(withdrawal).toHaveValue("30.00");
  await drawer.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(next).toBeEnabled();
  await expectFixedReview();
  await drawer.getByRole("button", { name: "Edit row 1", exact: true }).click();
  await expect(withdrawal).toHaveValue("12.5");
  await drawer.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    drawer.getByRole("button", { name: "Close", exact: true }),
  ).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  expect(edits).toHaveLength(0);
});

/** Keep the drawer in Arabic even when the server returns an English failure message. */
test("localizes the statement import and saves Arabic decimal input", async ({
  page,
}) => {
  const { bank, edits } = await mockStatement(page, "failed");
  await page.goto(`${bank}/statement-imports?lang=ar`);
  const drawer = page.getByRole("dialog", {
    name: "استيراد كشف حساب بنكي بالذكاء الاصطناعي",
  });
  await drawer.getByTestId("statement-file").setInputFiles(file);
  await expect(drawer.getByText(/كيلوبايت/)).toBeVisible();
  await drawer.getByRole("button", { name: "متابعة", exact: true }).click();
  await expect(drawer.getByText(/تعذر حفظ بيانات كشف الحساب/)).toBeVisible();
  await expect(drawer).not.toContainText("Could not save");
  await drawer.getByRole("button", { name: "إعادة المسح الضوئي" }).click();
  await expect(
    drawer.getByRole("heading", { name: "مراجعة المعاملات" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(drawer.getByText("المرجع", { exact: true })).toBeVisible();
  await expect(drawer.getByTestId("statement-row-41")).toHaveText(
    "Wire transfer",
  );
  await drawer
    .getByRole("button", { name: /تعديل الصف/ })
    .first()
    .click();
  await drawer.getByLabel("السحب", { exact: true }).fill("١٢٫٥٠");
  await drawer.getByRole("button", { name: "حفظ الصف" }).click();
  await drawer.getByRole("button", { name: "المتابعة إلى الاستيراد" }).click();
  expect(edits).toMatchObject([
    { rows: [{ id: 41, amount: -12.5, date: "2026-01-12" }] },
  ]);
  await expect(
    drawer.getByRole("heading", { name: "استيراد المعاملات" }),
  ).toBeVisible();
});

/** A failed scan can be retried without uploading again and discarded only after confirmation. */
test("retries and discards a saved scan", async ({ page }) => {
  const { bank, uploads, posts } = await mockStatement(page, "failed");
  await page.goto(`${bank}/statement-imports`);
  const drawer = statementDrawer(page);
  await drawer.getByRole("button", { name: "Resume" }).click();
  await expect(page).toHaveURL(`${bank}/transactions?filter=all`);
  await drawer.getByRole("button", { name: "Retry scan" }).click();
  await expect(drawer.getByTestId("statement-row-41")).toBeVisible();
  const discard = drawer.getByRole("button", { name: "Discard draft" });
  const dialog = page.getByRole("alertdialog");
  await discard.click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await discard.click();
  await dialog.getByRole("button", { name: "Discard draft" }).click();
  await expect(drawer.locator('[aria-current="step"]')).toContainText("Upload");
  await expect(page).toHaveURL(`${bank}/transactions?filter=all`);
  await expect(drawer.getByText(file.name)).toHaveCount(0);
  expect(uploads).toHaveLength(0);
  expect(posts).toHaveLength(0);
});

/** Reload a stale selection before allowing a second attempt to post. */
test("requires a fresh review after a posting conflict", async ({ page }) => {
  const { bank, posts } = await mockStatement(page, "resume");
  const conflict = Promise.withResolvers<void>();
  await page.route(
    "**/statement-imports/17/post",
    /** Hold the response until the drawer's pending state has been checked. */
    async (route) => {
      await conflict.promise;
      await route.fulfill({ status: 409, json: { message: "Stale revision" } });
    },
    { times: 1 },
  );
  await page.goto(`${bank}/statement-imports/17`);
  const drawer = statementDrawer(page);
  const duplicate = drawer.getByRole("checkbox", {
    name: "Confirm and include duplicate row 2",
  });
  await duplicate.press("Space");
  await expect(duplicate).toBeChecked();
  await drawer.getByRole("button", { name: "Continue to post" }).click();
  const post = drawer.getByRole("button", { name: "Post transactions" });
  await post.click();
  const close = drawer.getByRole("button", { name: "Close", exact: true });
  await expect(close).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeVisible();
  conflict.resolve();
  await expect(drawer.getByText(/This draft changed/)).toBeVisible();
  await expect(close).toBeEnabled();
  await expect(post).toBeDisabled();
  await drawer.getByRole("button", { name: "Reload draft" }).click();
  await expect(duplicate).not.toBeChecked();
  await postStatement(page, bank);
  expect(posts).toEqual([{ revision: 2 }]);
});
