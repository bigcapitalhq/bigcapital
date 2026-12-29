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
  start: "upload" | "resume" | "failed",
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
    start === "resume" ? "ready" : start === "failed" ? "failed" : "queued";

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
      error_message: null,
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
          if (status === "scanning") status = "ready";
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
  return { bank, uploads, edits, posts };
}

/** Confirm the reviewed selection and return to this account's uncategorized feed. */
async function postStatement(page: Page, bank: string) {
  await page.getByRole("button", { name: "Continue to post" }).click();
  await page.getByRole("button", { name: "Post transactions" }).click();
  await expect(page).toHaveURL(`${bank}/transactions?filter=uncategorized`);
}

/** Verify the upload, validation, signed correction and default duplicate exclusion. */
test("reviews a scanned statement before posting the corrected withdrawal", async ({
  page,
}) => {
  const { bank, uploads, edits, posts } = await mockStatement(page, "upload");
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`${bank}/transactions?filter=all`);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByText("Scan bank statement", { exact: true }).click();
  await page.getByTestId("statement-file").setInputFiles({
    name: "statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("date,amount"),
  });
  await expect(
    page.getByRole("button", { name: "Scan statement" }),
  ).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("PDF, JPG or PNG");
  await page.getByTestId("statement-file").setInputFiles(file);
  await page.getByRole("button", { name: "Scan statement" }).click();
  await expect(page).toHaveURL(`${bank}/statement-imports/17`);
  expect(uploads).toHaveLength(1);
  expect(uploads[0]).toContain('name="file"; filename="statement.png"');
  expect(uploads[0]).toContain("Content-Type: image/png");

  const first = page.getByTestId("statement-row-41");
  const duplicate = page.getByRole("checkbox", {
    name: "Confirm and include duplicate row 2",
  });
  await expect(first).toContainText("Wire transfer", { timeout: 15_000 });
  await expect(duplicate).not.toBeChecked();
  await page.getByRole("button", { name: "View original" }).click();
  const original = page.getByRole("img", { name: file.name });
  await expect(original).toHaveAttribute("src", /^blob:/);
  const edit = page.getByRole("button", { name: "Edit row 1" });
  const withdrawal = page.getByLabel("Withdrawal", { exact: true });
  await edit.click();
  await withdrawal.fill("30.00");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByRole("button", { name: "Save row" })).toBeInViewport({
    ratio: 1,
  });
  await expect(original).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(withdrawal).toBeHidden();
  await expect(page.getByText("Missing amount", { exact: true })).toBeVisible();
  expect(edits).toHaveLength(0);
  await page.getByRole("button", { name: "Close document" }).click();
  await expect(original).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Continue to post" }),
  ).toBeDisabled();
  await edit.click();
  await expect(withdrawal).toHaveValue("");
  await page
    .getByLabel("Description", { exact: true })
    .fill("Wire service fee");
  await withdrawal.fill("12.50");
  await page.getByRole("button", { name: "Save row" }).click();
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

/** Keep a duplicate confirmed when switching from filtered results back to all rows. */
test("resumes a saved statement and includes a confirmed duplicate", async ({
  page,
}) => {
  const { bank, uploads, posts } = await mockStatement(page, "resume");
  await page.goto(`${bank}/statement-imports/17`);
  const row = page.getByTestId("statement-row-42");
  await expect(row).toContainText("Customer payment", { timeout: 30_000 });
  const fee = page.getByText("Wire service fee", { exact: true });
  await expect(fee).toBeVisible();
  await page.getByRole("button", { name: "Add row" }).click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save row" })).toBeHidden();
  await page.getByRole("button", { name: "Duplicates" }).click();
  await expect(fee).toBeHidden();
  await expect(
    page.getByText("Possible duplicate", { exact: true }),
  ).toBeVisible();
  const duplicate = page.getByRole("checkbox", {
    name: "Confirm and include duplicate row 2",
  });
  await expect(duplicate).not.toBeChecked();
  await page.locator("label").filter({ has: duplicate }).click();
  await expect(duplicate).toBeChecked();
  await page.getByRole("button", { name: "All rows" }).click();
  await expect(fee).toBeVisible();
  await expect(duplicate).toBeChecked();
  await postStatement(page, bank);
  expect(uploads).toHaveLength(0);
  expect(posts).toEqual([{ revision: 2, confirmed_duplicate_row_ids: [42] }]);
});

/** Preserve an unfinished correction when the grid recycles offscreen rows. */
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
  await page.goto(`${bank}/statement-imports/17`);
  const table = page.getByTestId("statement-table");
  const first = page.getByTestId("statement-row-1000");
  const withdrawal = page.getByLabel("Withdrawal", { exact: true });
  await expect(first).toBeVisible();
  await page.getByRole("button", { name: "Edit row 1", exact: true }).click();
  await withdrawal.fill("30.00");
  await table.evaluate(
    /** Move far enough to unmount the first row and its editor. */
    (element) => element.scrollTo(0, element.scrollHeight),
  );
  await expect(page.getByTestId("statement-row-1174")).toBeVisible();
  await expect(withdrawal).toHaveCount(0);
  await table.evaluate(
    /** Bring the saved row and its unsaved correction back into view. */
    (element) => element.scrollTo(0, 0),
  );
  await expect(withdrawal).toHaveValue("30.00");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Edit row 1", exact: true }).click();
  await expect(withdrawal).toHaveValue("12.5");
  expect(edits).toHaveLength(0);
});

/** A failed scan can be retried without uploading again and discarded only after confirmation. */
test("retries and discards a saved scan", async ({ page }) => {
  const { bank, uploads, posts } = await mockStatement(page, "failed");
  await page.goto(`${bank}/statement-imports`);
  await page.getByRole("button", { name: "Resume" }).click();
  await page.getByRole("button", { name: "Retry scan" }).click();
  await expect(page.getByTestId("statement-row-41")).toBeVisible();
  const discard = page.getByRole("button", { name: "Discard draft" });
  const dialog = page.getByRole("alertdialog");
  await discard.click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await discard.click();
  await dialog.getByRole("button", { name: "Discard draft" }).click();
  await expect(page).toHaveURL(`${bank}/statement-imports`);
  await expect(page.getByText(file.name)).toHaveCount(0);
  expect(uploads).toHaveLength(0);
  expect(posts).toHaveLength(0);
});

/** Reload a stale selection before allowing a second attempt to post. */
test("requires a fresh review after a posting conflict", async ({ page }) => {
  const { bank, posts } = await mockStatement(page, "resume");
  await page.route(
    "**/statement-imports/17/post",
    /** Simulate a concurrent change immediately before the first post. */
    (route) =>
      route.fulfill({ status: 409, json: { message: "Stale revision" } }),
    { times: 1 },
  );
  await page.goto(`${bank}/statement-imports/17`);
  const duplicate = page.getByRole("checkbox", {
    name: "Confirm and include duplicate row 2",
  });
  await duplicate.press("Space");
  await expect(duplicate).toBeChecked();
  await page.getByRole("button", { name: "Continue to post" }).click();
  const post = page.getByRole("button", { name: "Post transactions" });
  await post.click();
  await expect(page.getByText(/This draft changed/)).toBeVisible();
  await expect(post).toBeDisabled();
  await page.getByRole("button", { name: "Reload draft" }).click();
  await expect(duplicate).not.toBeChecked();
  await postStatement(page, bank);
  expect(posts).toEqual([{ revision: 2 }]);
});
