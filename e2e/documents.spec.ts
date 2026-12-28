import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const png = readFileSync(
  resolve(__dirname, "../packages/webapp/public/logo192.png"),
);
const scan = {
  id: 1,
  key: "org/scan",
  origin_name: "receipt.png",
  mime_type: "image/png",
  size: png.length,
  created_at: "2026-05-20T12:00:00Z",
  model_refs: [],
};

/** Exercise the sidebar, immediate multipart upload, and preview without requiring S3. */
test("drops a document onto the empty table and previews it from the category cell", async ({
  page,
}) => {
  const uploads: string[] = [];
  await page.route(
    "**/api/attachments*",
    /**
     * Make the uploaded file visible to the next list request.
     */
    (route) => {
      const request = route.request();
      if (request.method() === "POST") {
        // Chromium may leave file bytes out of intercepted multipart requests.
        const multipart = request.postDataBuffer()!.toString("latin1");
        if (multipart.includes('filename="rejected.png"')) {
          return route.fulfill({
            status: 400,
            json: { message: "Invalid file" },
          });
        }
        uploads.push(multipart);
        return route.fulfill({ json: { data: scan } });
      }
      const documents = uploads.length ? [scan] : [];
      return route.fulfill({ json: { documents, total: documents.length } });
    },
  );
  await page.route(
    "**/api/attachments/org%2Fscan",
    /**
     * Return the original PNG only for the encoded storage key.
     */
    (route) => route.fulfill({ contentType: scan.mime_type, body: png }),
  );
  let linkRequests = 0;
  await page.route(
    "**/api/attachments/*/links",
    /**
     * Track unexpected lookups for a standalone upload.
     */
    (route) => {
      linkRequests++;
      return route.fulfill({ json: [] });
    },
  );

  await page.goto("/");
  await expect(
    page.getByRole("main", { name: "Accounting dashboard" }),
  ).toBeVisible({ timeout: 30_000 });
  const sidebar = page.locator(".sidebar__menu .sidebar-menu");
  await expect(sidebar).toContainText(/Documents\s*Reports/, {
    timeout: 30_000,
  });
  await sidebar.getByText("Documents", { exact: true }).click();
  await expect(page).toHaveURL(/\/documents$/);
  const table = page.getByTestId("documents-dropzone");
  await expect(table).toContainText("Drop documents here to upload");
  await expect(table.getByText(/^Upload date$/i)).toBeVisible();
  await expect(table.getByText("Name", { exact: true })).toBeVisible();
  await expect(table.getByText(/^Document category$/i)).toBeVisible();
  await table.evaluate(
    /**
     * Deliver actual file bytes through the browser's drag-and-drop API.
     */
    (target, bytes) => {
      const dataTransfer = new DataTransfer();
      for (const name of ["receipt.png", "rejected.png"]) {
        dataTransfer.items.add(
          new File([new Uint8Array(bytes)], name, { type: "image/png" }),
        );
      }
      target.dispatchEvent(
        new DragEvent("drop", { bubbles: true, dataTransfer }),
      );
    },
    [...png],
  );

  await expect(page.getByText(/Could not upload rejected\.png/)).toBeVisible();
  await expect(table.locator('[data-document-id="1"]')).toHaveText([
    /2026/,
    /receipt\.png/,
    "Uncategorized",
  ]);
  expect(uploads).toHaveLength(1);
  expect(uploads[0]).toContain('name="file"; filename="receipt.png"');
  expect(uploads[0]).toContain("Content-Type: image/png");
  await table.getByText("Uncategorized", { exact: true }).click();
  const dialog = page.getByRole("dialog");
  const preview = dialog.getByAltText(scan.origin_name);
  const details = dialog.getByRole("heading", { name: "Document details" });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveJSProperty("naturalWidth", 192);
  await expect(details).toBeVisible();
  expect((await details.boundingBox())!.x).toBeGreaterThan(
    (await preview.boundingBox())!.x,
  );
  await expect(dialog).toContainText("Uncategorized");
  await expect(dialog.getByText("Linked transactions")).toHaveCount(0);
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download" }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe(scan.origin_name);
  expect(readFileSync((await saved.path())!)).toEqual(png);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(linkRequests).toBe(0);
});

/** Keep a linked document's details available when its first preview request fails. */
test("opens a linked bill by name and retries its PDF preview", async ({
  page,
}) => {
  await page.addInitScript(
    /**
     * Exercise the browser PDF path in Chromium's plugin-free headless shell.
     */
    () => Object.defineProperty(navigator, "pdfViewerEnabled", { value: true }),
  );
  const pdf = await page.pdf();
  const bill = {
    ...scan,
    key: "org/bill",
    origin_name: "bill.pdf",
    mime_type: "application/pdf",
    size: pdf.length,
    model_refs: ["Bill"],
  };
  await page.route(
    "**/api/attachments*",
    /**
     * Seed one document linked to an existing bill.
     */
    (route) => route.fulfill({ json: { documents: [bill], total: 1 } }),
  );
  let attempts = 0;
  await page.route(
    "**/api/attachments/org%2Fbill",
    /**
     * Simulate a temporary file retrieval failure.
     */
    (route) =>
      ++attempts === 1
        ? route.fulfill({ status: 404 })
        : route.fulfill({ contentType: bill.mime_type, body: pdf }),
  );
  await page.route(
    "**/api/attachments/org%2Fbill/links",
    /**
     * Keep the linked bill available even when the PDF cannot be fetched.
     */
    (route) =>
      route.fulfill({
        json: [{ model_ref: "Bill", model_id: 12, reference: "B-12" }],
      }),
  );
  await page.goto("/documents");
  const table = page.getByTestId("documents-dropzone");
  await expect(table.getByText("Bill", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  expect(attempts).toBe(0);
  await table.getByTestId("document-row").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Bill");
  await expect(
    dialog.getByRole("button", { name: "Bill → #B-12" }),
  ).toBeVisible();
  await dialog
    .getByRole("alert")
    .getByRole("button", { name: "Try again" })
    .click();
  await expect(dialog.locator("iframe")).toBeVisible();
  expect(attempts).toBe(2);
});

/** Retry a failed link lookup and open the chosen invoice by its stored ID. */
test("opens the invoice linked to a document shared by multiple transactions", async ({
  page,
}) => {
  const file = { ...scan, model_refs: ["Bill", "SaleInvoice"] };
  let downloads = 0;
  await page.route(
    "**/api/attachments*",
    /**
     * Return distinct categories for a document attached to three records.
     */
    (route) => route.fulfill({ json: { documents: [file], total: 1 } }),
  );
  await page.route(
    "**/api/attachments/org%2Fscan",
    /**
     * Keep the original preview independent of the record lookup.
     */
    (route) => {
      downloads++;
      return route.fulfill({ contentType: scan.mime_type, body: png });
    },
  );
  let linkRequests = 0;
  await page.route(
    "**/api/attachments/org%2Fscan/links",
    /**
     * Include two invoices to ensure the category does not collapse distinct records.
     */
    (route) => {
      linkRequests++;
      if (linkRequests === 1) return route.fulfill({ status: 404 });
      return route.fulfill({
        json: [
          { model_ref: "Bill", model_id: 12, reference: "B-12" },
          { model_ref: "SaleInvoice", model_id: 42, reference: "INV-001" },
          { model_ref: "SaleInvoice", model_id: 43, reference: "#INV-002" },
        ],
      });
    },
  );
  await page.route(
    "**/api/sale-invoices/42",
    /**
     * Provide a complete invoice header for the real transaction drawer.
     */
    (route) =>
      route.fulfill({
        json: {
          id: 42,
          invoice_no: "INV-001",
          customer: { id: 17, display_name: "Harbor Market" },
          customer_id: 17,
          due_date: "2026-05-30",
          invoice_date_formatted: "May 20, 2026",
          total_formatted: "$110.00",
          entries: [],
          is_delivered: true,
          is_fully_paid: true,
        },
      }),
  );
  await page.goto("/documents");
  const row = page.getByTestId("document-row");
  await expect(row).toBeVisible({ timeout: 30_000 });
  expect(linkRequests).toBe(0);
  await row.click();
  const details = page.getByRole("dialog").locator("aside");
  await expect(
    details.getByText("Linked transactions", { exact: true }),
  ).toBeVisible();
  await expect(details.getByRole("alert")).toContainText(
    "Could not load linked transactions",
  );
  await expect(
    page.getByRole("dialog").getByAltText(scan.origin_name),
  ).toBeVisible();
  await details.getByRole("button", { name: "Try again" }).click();
  await expect(
    details.getByRole("button", { name: "Bill → #B-12" }),
  ).toBeVisible();
  await expect(
    details.getByRole("button", { name: "Sale Invoice → #INV-002" }),
  ).toBeVisible();
  expect(linkRequests).toBe(2);
  expect(downloads).toBe(1);
  const invoice = page.waitForRequest("**/api/sale-invoices/42");
  await details
    .getByRole("button", { name: "Sale Invoice → #INV-001" })
    .click();
  expect((await invoice).method()).toBe("GET");
  await expect(
    page.getByRole("heading", { name: "Document details" }),
  ).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Invoice details (INV-001)" }),
  ).toBeVisible();
});

/**
 * Restrict the test user to the specified attachment permissions.
 */
async function mockAttachmentPermissions(page: Page, actions: string[]) {
  await page.route(
    "**/api/dashboard/boot",
    /**
     * Keep the workspace features and replace attachment access for this role.
     */
    async (route) => {
      const response = await route.fetch();
      const meta = await response.json();
      const abilities = actions.map(
        /**
         * Grant each action independently of upload access.
         */
        (action) => ({ action, subject: "Attachment" }),
      );
      await route.fulfill({ response, json: { ...meta, abilities } });
    },
  );
}

/** View-only users can download a selected file or preview it without upload or delete controls. */
test("allows preview and single-file download with view-only permission", async ({
  page,
}) => {
  await mockAttachmentPermissions(page, ["View"]);
  const file = { ...scan, model_refs: ["Bill"] };
  await page.route(
    "**/api/attachments*",
    /**
     * Return one visible document for the restricted role.
     */
    (route) => route.fulfill({ json: { documents: [file], total: 1 } }),
  );
  await page.route(
    "**/api/attachments/org%2Fscan/links",
    /**
     * The user can view this attachment but cannot open the linked bill.
     */
    (route) => route.fulfill({ json: [] }),
  );
  await page.route(
    "**/api/attachments/org%2Fscan",
    /**
     * Serve an unsupported type to verify the download-only fallback.
     */
    (route) =>
      route.fulfill({ contentType: "application/octet-stream", body: png }),
  );
  await page.goto("/documents");
  const table = page.getByTestId("documents-dropzone");
  await expect(table.getByTestId("document-row")).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByRole("button", { name: "Upload documents" }),
  ).toHaveCount(0);
  await expect(table.locator("input[type=file]")).toHaveCount(0);
  await table.getByLabel("Select row 1", { exact: true }).press("Space");
  await expect(page.getByText("1 selected", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe(file.origin_name);
  expect(readFileSync((await saved.path())!)).toEqual(png);
  const links = page.waitForResponse("**/api/attachments/org%2Fscan/links");
  await table.locator('[data-document-id="1"]').first().click();
  await links;
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Download this file to view it.");
  await expect(dialog.getByText("Linked transactions")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /Bill →/ })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Download" })).toBeEnabled();
});

/** Package two selected files from separate pages without overwriting a duplicate filename. */
test("downloads same-named documents across pages in one ZIP", async ({
  page,
}) => {
  await mockAttachmentPermissions(page, ["View"]);
  const secondPng = readFileSync(
    resolve(__dirname, "../packages/webapp/public/logo512.png"),
  );
  const files = Array.from(
    { length: 21 },
    /**
     * Keep distinct document keys even when the original name is the same.
     */
    (_, index) => ({
      ...scan,
      id: index + 1,
      key: `org/file-${index + 1}`,
      size: index === 20 ? secondPng.length : png.length,
    }),
  );
  await page.route(
    "**/api/attachments*",
    /**
     * Serve the requested page so only one selected row is visible at a time.
     */
    (route) => {
      const params = new URL(route.request().url()).searchParams;
      const size = Number(params.get("page_size"));
      const start = (Number(params.get("page")) - 1) * size;
      return route.fulfill({
        json: {
          documents: files.slice(start, start + size),
          total: files.length,
        },
      });
    },
  );
  const requests: string[] = [];
  await page.route(
    "**/api/attachments/org%2Ffile-*",
    /**
     * Record each requested key and return distinct original bytes for the two pages.
     */
    (route) => {
      const key = decodeURIComponent(
        new URL(route.request().url()).pathname.slice(
          "/api/attachments/".length,
        ),
      );
      requests.push(key);
      return route.fulfill({
        contentType: scan.mime_type,
        body: key === "org/file-21" ? secondPng : png,
      });
    },
  );
  await page.goto("/documents");
  const table = page.getByTestId("documents-dropzone");
  const first = table.getByLabel("Select row 1", { exact: true });
  await first.press("Space");
  await table.getByRole("button", { name: "Next page" }).click();
  await expect(table.locator('[data-document-id="21"]').first()).toBeVisible();
  await first.press("Space");
  await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe("documents.zip");
  const archive = readFileSync((await saved.path())!);
  expect(requests.sort()).toEqual(["org/file-1", "org/file-21"]);
  expect(archive.readUInt32LE(0)).toBe(0x04034b50);
  expect(archive.includes("receipt.png")).toBe(true);
  expect(archive.includes("receipt (2).png")).toBe(true);
  expect(archive.includes(png)).toBe(true);
  expect(archive.includes(secondPng)).toBe(true);
});

/**
 * Serve a paginated library and record deletes without contacting storage.
 */
async function mockDocumentDeletes(
  page: Page,
  count: number,
  failOnce?: string,
) {
  let documents = Array.from(
    { length: count },
    /**
     * Include one document linked to a transaction.
     */
    (_, index) => ({
      ...scan,
      id: index + 1,
      key: `org/file-${index + 1}`,
      origin_name: `receipt-${index + 1}.png`,
      model_refs: index === 1 ? ["Bill"] : [],
    }),
  );
  const deletes: string[] = [];
  await page.route(
    /\/api\/attachments(?:[/?]|$)/,
    /**
     * Remove successful deletes from the next list response and fail one key once.
     */
    (route) => {
      const request = route.request();
      const { pathname, searchParams } = new URL(request.url());
      if (request.method() === "DELETE") {
        const key = pathname.slice("/api/attachments/".length);
        deletes.push(key);
        if (key === failOnce) {
          failOnce = undefined;
          return route.fulfill({ status: 500, json: { message: "Try again" } });
        }
        documents = documents.filter(
          /**
           * Match only a single encoded tenant storage key.
           */
          (file) => encodeURIComponent(file.key) !== key,
        );
        return route.fulfill({ json: { status: 200 } });
      }
      const size = Number(searchParams.get("page_size"));
      const start = (Number(searchParams.get("page")) - 1) * size;
      return route.fulfill({
        json: {
          documents: documents.slice(start, start + size),
          total: documents.length,
        },
      });
    },
  );
  return deletes;
}

/** Confirm the precise set of linked and standalone files and retry only failed deletes. */
test("cancels bulk deletion and retries only the failed document", async ({
  page,
}) => {
  const deletes = await mockDocumentDeletes(page, 3, "org%2Ffile-2");
  await page.goto("/documents");
  const table = page.getByTestId("documents-dropzone");
  const rows = table.getByTestId("document-row");
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  const first = table.getByLabel("Select row 1", { exact: true });
  const second = table.getByLabel("Select row 2", { exact: true });
  const remove = page.getByRole("button", { name: "Delete", exact: true });
  const alert = page.getByRole("alertdialog");
  const confirm = alert.getByRole("button", { name: /^Delete/ });

  await table.getByLabel("Select all rows").press("Space");
  await page.getByRole("button", { name: "Clear selection" }).click();
  await expect(remove).toBeHidden();
  await expect(first).not.toBeChecked();
  await first.press("Space");
  await second.press("Space");
  await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
  await remove.click();
  await expect(alert).toContainText(/linked transactions/i);
  await expect(alert.getByRole("listitem")).toHaveText([
    "receipt-1.png",
    "receipt-2.png",
  ]);
  await alert.getByRole("button", { name: "Cancel" }).click();
  await expect(alert).toBeHidden();
  expect(deletes).toEqual([]);
  await expect(first).toBeChecked();
  await expect(second).toBeChecked();

  await remove.click();
  await confirm.click();
  await expect(page.getByText(/Deleted 1 of 2 documents/)).toBeVisible();
  await expect(rows).toHaveText(["receipt-2.png", "receipt-3.png"]);
  expect([...deletes].sort()).toEqual(["org%2Ffile-1", "org%2Ffile-2"]);
  await expect(first).toBeChecked();
  await expect(second).not.toBeChecked();
  await expect(alert).toBeHidden();
  await remove.click();
  await expect(alert.getByRole("listitem")).toHaveText(["receipt-2.png"]);
  await confirm.click();
  await expect(rows).toHaveText(["receipt-3.png"]);
  expect(deletes.slice(2)).toEqual(["org%2Ffile-2"]);
  await expect(alert).toBeHidden();
  await expect(remove).toBeHidden();
  await expect(first).not.toBeChecked();
});

/** Preserve explicit choices across pages and return to a populated page after deletion. */
test("deletes selected documents across pages and leaves the emptied final page", async ({
  page,
}) => {
  await mockAttachmentPermissions(page, ["View", "Delete"]);
  const deletes = await mockDocumentDeletes(page, 21);
  await page.goto("/documents");
  const table = page.getByTestId("documents-dropzone");
  const first = table.getByTestId("document-row").first();
  await expect(first).toHaveText("receipt-1.png", { timeout: 30_000 });
  await expect(
    page.getByRole("button", { name: "Upload documents" }),
  ).toHaveCount(0);
  await table.getByLabel("Select row 1", { exact: true }).press("Space");
  await table.getByRole("button", { name: "Next page" }).click();
  await expect(first).toHaveText("receipt-21.png");
  await expect(page.getByText("1 selected", { exact: true })).toBeVisible();
  await expect(
    table.getByLabel("Select row 1", { exact: true }),
  ).not.toBeChecked();
  await table.getByLabel("Select all rows").press("Space");
  await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("alertdialog").getByRole("listitem")).toHaveText([
    "receipt-1.png",
    "receipt-21.png",
  ]);
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /^Delete/ })
    .click();
  await expect(first).toHaveText("receipt-2.png");
  await expect(
    table.getByLabel("Select row 1", { exact: true }),
  ).not.toBeChecked();
  expect(deletes.sort()).toEqual(["org%2Ffile-1", "org%2Ffile-21"]);
});

/** Treat uploaded text as plain content and disclose when the preview is partial. */
test("previews long text safely and downloads the complete file", async ({
  page,
}) => {
  const body =
    "<strong>Ledger</strong>\n" + "row\n".repeat(17000) + "End of file";
  const file = {
    ...scan,
    origin_name: "ledger.txt",
    mime_type: "text/plain",
    size: body.length,
  };
  await page.route(
    "**/api/attachments*",
    /**
     * Return metadata for a file larger than the preview limit.
     */
    (route) => route.fulfill({ json: { documents: [file], total: 1 } }),
  );
  await page.route(
    "**/api/attachments/org%2Fscan",
    /**
     * Simulate storage that identifies text as binary data.
     */
    (route) => route.fulfill({ contentType: "application/octet-stream", body }),
  );
  await page.goto("/documents");
  await page.getByRole("button", { name: file.origin_name }).press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("note")).toContainText("Only the beginning");
  await expect(dialog.locator("pre")).toContainText("<strong>Ledger</strong>");
  await expect(dialog.locator("pre")).not.toContainText("End of file");
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download" }).click();
  expect(readFileSync((await (await download).path())!, "utf8")).toBe(body);
});
