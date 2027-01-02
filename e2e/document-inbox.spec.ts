import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const image = readFileSync(
  resolve(__dirname, "../packages/webapp/public/logo192.png"),
);
const address = "docs-1234567890abcdef1234567890abcdef@inbox.example.org";
const account = "maya@example.org";

/** Provide wire-format inbox responses while leaving authentication and the rest of Documents intact. */
async function inboxFixture(page: Page, created: boolean) {
  const files = [
    {
      id: 1,
      file_name: "invoice.png",
      mime_type: "image/png",
      size: image.length,
      status: "pending",
      automatic: false,
    },
    {
      id: 2,
      file_name: "packing-slip.png",
      mime_type: "image/png",
      size: image.length,
      status: "pending",
      automatic: false,
    },
    {
      id: 3,
      file_name: "notes.txt",
      mime_type: "text/plain",
      size: 22,
      status: "blocked",
      reason: "unsupported",
      automatic: false,
    },
  ];
  let currentAddress = created ? address : undefined;
  let enabled = created;
  let automatic = false;
  let sent = false;
  const submissions: number[][] = [];
  const discards: number[][] = [];
  const renames: string[] = [];
  const documents: {
    id: number;
    key: string;
    origin_name: string;
    mime_type: string;
    created_at: string;
    size: number;
    model_refs: string[];
  }[] = [];

  await page.route(
    /\/api\/attachments(?:[/?]|$)/,
    /** Expose shared files only after an explicit submission. */
    (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/attachments")
        return route.fulfill({ json: { documents, total: documents.length } });
      return route.fulfill({ contentType: "image/png", body: image });
    },
  );
  await page.route(
    /\/api\/document-inbox(?:[/?]|$)/,
    /** Handle state changes using the same snake-case request and response fields as NestJS. */
    (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const endpoint = url.pathname.slice("/api/document-inbox".length);
      if (!endpoint) {
        return route.fulfill({
          json: {
            available: true,
            receiving: true,
            enabled,
            address: currentAddress,
            account_email: account,
            allow_automatic: true,
            automatic,
            pending_count: created
              ? files.filter(
                  /** Count pending attachments, independent of message count. */
                  (file) => file.status === "pending",
                ).length
              : 0,
            processing_count: 0,
            latest_document_id: documents.at(-1)?.id,
            latest_message_id: created ? 1 : undefined,
          },
        });
      }
      if (endpoint === "/messages") {
        const receipts = created
          ? [
              {
                id: 1,
                sender: "billing@northwind.example",
                subject: "December delivery",
                received_at: "2026-12-29T10:30:00Z",
                expires_at: "2027-01-28T10:30:00Z",
                omitted_count: 0,
                files,
              },
            ]
          : [];
        return route.fulfill({
          json: { messages: receipts, total: receipts.length, page_size: 12 },
        });
      }
      if (endpoint.endsWith("/preview"))
        return route.fulfill({ contentType: "image/png", body: image });
      if (endpoint === "/address" && request.method() === "PATCH") {
        const { prefix } = request.postDataJSON();
        renames.push(prefix);
        if (prefix === "unavailable") return route.fulfill({ status: 409 });
        currentAddress = address.replace(/^docs-/, prefix + "-");
      } else if (endpoint === "/address") {
        currentAddress = address;
        enabled = true;
      } else if (endpoint === "/settings") {
        const { action } = request.postDataJSON();
        if (action === "rotate")
          currentAddress = address.replace("1234", "abcd");
        if (action === "disable" || action === "enable")
          enabled = action === "enable";
        if (action === "manual") automatic = false;
      } else if (endpoint === "/verification") {
        sent = true;
      } else if (endpoint === "/verify") {
        if (!sent || request.postDataJSON().code !== "012345")
          return route.fulfill({
            status: 400,
            json: { message: "Invalid code" },
          });
        automatic = true;
      } else if (endpoint === "/submit" || endpoint === "/discard") {
        const ids: number[] = request.postDataJSON().file_ids;
        const submit = endpoint === "/submit";
        (submit ? submissions : discards).push(ids);
        const results = ids.map(
          /** Simulate a partial failure for a batch and let the user discard the remaining slip. */
          (id) => {
            const file = files.find(
              /** Match exactly the checked item. */
              (candidate) => candidate.id === id,
            );
            if (!file || file.status !== "pending" || (submit && id === 2))
              return { file_id: id, success: false };
            file.status = submit ? "filed" : "discarded";
            if (submit) {
              const key = "org/" + id;
              Object.assign(file, { document_key: key });
              documents.push({
                id,
                key,
                origin_name: file.file_name,
                mime_type: file.mime_type,
                created_at: new Date().toISOString(),
                size: image.length,
                model_refs: [],
              });
            }
            return { file_id: id, success: true };
          },
        );
        return route.fulfill({ json: results });
      } else return route.abort();
      return route.fulfill({ status: 204 });
    },
  );
  await page.goto("/documents");
  const button = page.getByRole("button", { name: /Received documents/ });
  await expect(button).toBeVisible({ timeout: 30000 });
  await button.click();
  return {
    dialog: page.getByRole("dialog").first(),
    button,
    renames,
    submissions,
    discards,
  };
}

/** Exercise first use, ownership verification and immediate address revocation. */
test("creates a personal address, verifies automatic filing and rotates or disables delivery", async ({
  page,
}) => {
  const { dialog } = await inboxFixture(page, false);
  await dialog.getByRole("button", { name: "Create my address" }).click();
  await expect(dialog).toContainText(address);
  await expect(dialog).toContainText("No emails yet");
  await dialog.getByRole("button", { name: "Inbox settings" }).click();
  await dialog.getByRole("button", { name: "Send verification code" }).click();
  const code = dialog.getByLabel(/Enter the six-digit code/);
  await code.fill("111111");
  await dialog.getByRole("button", { name: "Verify and enable" }).click();
  await expect(dialog.getByRole("alert")).toContainText("invalid or expired");
  await code.fill("012345");
  await code.press("Enter");
  await expect(
    dialog.getByRole("button", { name: "Review all files first" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Review all files first" }).click();
  await expect(
    dialog.getByRole("button", { name: "Send verification code" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Generate new address" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Generate new address" })
    .click();
  await expect(dialog).toContainText("docs-abcd");
  await dialog.getByRole("button", { name: "Disable address" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Disable address" })
    .click();
  await expect(
    dialog.getByRole("button", { name: "Enable address" }),
  ).toBeVisible();
  await dialog.getByText("Back to inbox", { exact: true }).click();
  await expect(dialog).toContainText("This address is disabled");
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
});

/** Keep the random part read-only and copy the saved address after an inline edit. */
test("edits just the prefix, cancels with Escape and restores failed changes", async ({
  page,
}) => {
  const { dialog, button, renames } = await inboxFixture(page, true);
  await page.evaluate(
    /** Keep clipboard assertions inside the test browser. */
    () => {
      let copied = "";
      Object.defineProperty(navigator, "clipboard", {
        value: {
          /** Record the full address passed by the copy action. */
          async writeText(value: string) {
            copied = value;
          },
          /** Read the test clipboard without any operating system permissions. */
          async readText() {
            return copied;
          },
        },
      });
    },
  );
  const editor = dialog.getByRole("textbox", { name: "Inbox address prefix" });
  const addressGroup = dialog.getByRole("group", {
    name: "Your inbox address",
  });
  const original = dialog.getByText("docs", { exact: true });
  await expect(original).toBeVisible();
  expect(
    await original.evaluate(
      /** Verify the inline name is fully visible beside the uneditable suffix. */
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
  await original.click();
  await expect(editor).toHaveValue("docs");
  await editor.fill("temporary");
  await editor.press("Escape");
  await expect(addressGroup).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await button.click();
  await expect(original).toBeVisible();
  await original.click();
  await editor.fill("wrong@example.com");
  await editor.press("Enter");
  await expect(page.getByText(/Use 1–31 letters/)).toBeVisible();
  await expect(dialog).toContainText(address);
  expect(renames).toEqual([]);

  await original.click();
  await editor.fill("NY-Invoices");
  await editor.press("Enter");
  const renamed = address.replace(/^docs-/, "ny-invoices-");
  await expect(dialog).toContainText(renamed);
  const copy = dialog.getByRole("button", { name: "Copy address" });
  await expect(copy).toHaveText("");
  await expect(copy.locator("svg")).toBeVisible();
  await copy.click();
  expect(
    await page.evaluate(
      /** Inspect the value written by the actual clipboard action. */
      () => navigator.clipboard.readText(),
    ),
  ).toBe(renamed);
  expect(renames).toEqual(["ny-invoices"]);
  await page.keyboard.press("Escape");
  await button.click();
  await expect(dialog).toContainText(renamed);
  await dialog.getByText("ny-invoices", { exact: true }).click();
  await editor.fill("unavailable");
  await editor.blur();
  await expect(
    page.getByText("Could not complete this action. Please try again."),
  ).toBeVisible();
  await expect(dialog).toContainText(renamed);
  expect(renames).toEqual(["ny-invoices", "unavailable"]);
});

/** Verify preview, batch results, confirmed discard and refresh of the shared library. */
test("reviews one private email with multiple files and retains a failed selection", async ({
  page,
}) => {
  const { dialog, button, submissions, discards } = await inboxFixture(
    page,
    true,
  );
  await expect(dialog.getByText("December delivery")).toHaveCount(1);
  await expect(dialog.getByAltText("invoice.png")).toBeVisible();
  const add = dialog.getByRole("button", { name: "Add to Documents" });
  await expect(add).toBeDisabled();
  await dialog.getByRole("button", { name: /notes\.txt/ }).click();
  await expect(dialog).toContainText("Password-protected PDFs are unsupported");
  const invoice = dialog.getByRole("checkbox", { name: "Select invoice.png" });
  const slip = dialog.getByRole("checkbox", {
    name: "Select packing-slip.png",
  });
  await invoice.check({ force: true });
  await slip.check({ force: true });
  await expect(dialog.getByAltText("packing-slip.png")).toBeVisible();
  await add.click();
  await expect(dialog).toContainText("Added to Documents");
  await expect(invoice).not.toBeVisible();
  await expect(slip).toBeChecked();
  expect(submissions).toEqual([[1, 2]]);
  const discard = dialog.getByRole("button", { name: "Discard", exact: true });
  await discard.click();
  const alert = page.getByRole("alertdialog");
  await expect(alert).toContainText("packing-slip.png");
  await expect(alert).not.toContainText("invoice.png");
  await alert.getByRole("button", { name: "Cancel" }).click();
  expect(discards).toEqual([]);
  await discard.click();
  await alert.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(dialog).toContainText("Discarded");
  expect(discards).toEqual([[2]]);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(button).toHaveText("Received documents");
  await expect(page.getByTestId("documents-dropzone")).toContainText(
    "invoice.png",
  );
  await expect(page.getByTestId("documents-dropzone")).toContainText(
    "Uncategorized",
  );
  await expect(page.getByTestId("documents-dropzone")).not.toContainText(
    "packing-slip.png",
  );
});
