import { test, expect, type Page } from "@playwright/test";
import { faker } from "@faker-js/faker";
import {
  createClosedReceiptViaApi,
  createCustomerViaApi,
  createDeliveredInvoiceViaApi,
  createItemViaApi,
  createOpenedBillViaApi,
  createVendorViaApi,
  findCustomerIdByName,
  findItemIdByName,
  findVendorIdByName,
  readApiAuth,
} from "./_api";

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || "http://localhost:3000";

const suffix = () => faker.string.alphanumeric(8).toUpperCase();

const CUSTOMER_NAME = `E2E QF Customer ${suffix()}`;
const VENDOR_NAME = `E2E QF Vendor ${suffix()}`;
const ITEM_NAME = `E2E QF Item ${suffix()}`;
const BILL_NUMBER = `QF-B-${suffix()}`;
const INVOICE_NUMBER = `QF-I-${suffix()}`;
const RECEIPT_NUMBER = `QF-R-${suffix()}`;

/**
 * Opens Quick find, picks the given resource type and selects the result
 * whose text matches the keyword (a document number).
 */
async function openFromQuickFind(page: Page, type: string, keyword: string) {
  await page.getByRole("button", { name: "Quick find" }).click();

  const input = page.getByPlaceholder("Search...");
  await expect(input).toBeVisible();

  // The resource type defaults to the current page's type (e.g. Bills on the
  // bills list) or to Customers elsewhere; pick the type explicitly.
  const typeButton = input.locator("xpath=..").getByRole("button");
  if ((await typeButton.textContent())?.trim() !== type) {
    await typeButton.click();
    await page.getByRole("menuitem", { name: type, exact: true }).click();
  }
  await input.fill(keyword);

  const result = page.getByRole("menuitem").filter({ hasText: keyword });
  await expect(result).toBeVisible({ timeout: 15_000 });
  await result.click();
}

/**
 * Drawers whose content includes the given text.
 */
const drawersWithText = (page: Page, text: string) =>
  page.locator(".drawer-portal").filter({ hasText: text });

/**
 * Clicks Print in the drawer showing the given document.
 */
async function printFromDrawer(page: Page, documentNumber: string) {
  const drawer = drawersWithText(page, documentNumber);
  await expect(drawer).toHaveCount(1, { timeout: 15_000 });
  await drawer.getByRole("button", { name: "Print" }).click();
}

test.describe("universal search (Quick find)", () => {
  test.beforeAll(async () => {
    const auth = readApiAuth();

    const [customer, vendor, item] = await Promise.all([
      createCustomerViaApi(API_BASE, auth, { displayName: CUSTOMER_NAME }),
      createVendorViaApi(API_BASE, auth, { displayName: VENDOR_NAME }),
      createItemViaApi(API_BASE, auth, { name: ITEM_NAME, type: "service" }),
    ]);
    const customerId =
      customer?.id ??
      (await findCustomerIdByName(API_BASE, auth, CUSTOMER_NAME));
    const vendorId =
      vendor?.id ?? (await findVendorIdByName(API_BASE, auth, VENDOR_NAME));
    const itemId =
      item?.id ?? (await findItemIdByName(API_BASE, auth, ITEM_NAME));

    await createOpenedBillViaApi(API_BASE, auth, {
      vendorId,
      itemId,
      rate: 120,
      billNumber: BILL_NUMBER,
    });
    await createDeliveredInvoiceViaApi(API_BASE, auth, {
      customerId,
      itemId,
      rate: 150,
      invoiceNo: INVOICE_NUMBER,
    });
    await createClosedReceiptViaApi(API_BASE, auth, {
      customerId,
      itemId,
      rate: 90,
      receiptNumber: RECEIPT_NUMBER,
    });
  });

  test("opens a bill from a page that does not mount the bill drawer", async ({
    page,
  }) => {
    await page.goto("/");
    await openFromQuickFind(page, "Bills", BILL_NUMBER);

    await expect(
      drawersWithText(page, `Bill details (${BILL_NUMBER})`),
    ).toHaveCount(1, { timeout: 15_000 });
  });

  test("opens exactly one bill drawer on the bills list page", async ({
    page,
  }) => {
    await page.goto("/bills");
    await expect(page.getByTestId("dashboard-topbar").locator("h1")).toHaveText(
      "Bills",
      { timeout: 30_000 },
    );
    await openFromQuickFind(page, "Bills", BILL_NUMBER);

    await expect(
      drawersWithText(page, `Bill details (${BILL_NUMBER})`),
    ).toHaveCount(1, { timeout: 15_000 });
  });

  test("prints an invoice opened from a page other than the invoices list", async ({
    page,
  }) => {
    await page.goto("/");
    await openFromQuickFind(page, "Invoices", INVOICE_NUMBER);
    await printFromDrawer(page, INVOICE_NUMBER);

    await expect(page.getByText("Invoice PDF Preview")).toBeVisible({
      timeout: 15_000,
    });
  });

  test("prints a receipt from its drawer on the receipts list page", async ({
    page,
  }) => {
    await page.goto("/receipts");
    await expect(page.getByTestId("dashboard-topbar").locator("h1")).toHaveText(
      "Receipts",
      { timeout: 30_000 },
    );
    await openFromQuickFind(page, "Receipts", RECEIPT_NUMBER);
    await printFromDrawer(page, RECEIPT_NUMBER);

    await expect(page.getByText("Receipt PDF Preview")).toBeVisible({
      timeout: 15_000,
    });
  });
});
