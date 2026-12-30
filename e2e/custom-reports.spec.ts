import { expect, test } from "@playwright/test";

test("save, reopen, edit, duplicate and delete a custom balance sheet" /** Exercise the actual report query, tenant API and directory. */, async ({
  page,
}) => {
  test.setTimeout(150000);
  const name = "Monthly review " + Date.now();
  const dialog = page.getByRole("dialog");
  await page.goto(
    "/financial-reports/balance-sheet?fromDate=2025-02-01&toDate=2025-02-28&previousYear=true&numberFormat%5Bprecision%5D=3",
  );
  await page
    .getByRole("button", { name: "Save as custom report" })
    .click({ timeout: 90000 });
  await dialog.locator('input[name="name"]').fill(name);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTitle(name)).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("Unsaved changes")).toHaveCount(0);
  await page.goto("/financial-reports");
  await page.getByRole("tab", { name: "Custom Reports" }).click();
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByTitle(name)).toBeVisible();
  const params = new URL(page.url()).searchParams;
  expect(params.get("fromDate")).toBe("2025-02-01");
  expect(params.get("toDate")).toBe("2025-02-28");
  expect(params.get("previousYear")).toBe("true");
  expect(params.get("numberFormat[precision]")).toBe("3");
  const changed = new URL(page.url());
  changed.searchParams.set("previousYear", "false");
  await page.goto(changed.toString());
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await page.getByTitle(name).click();
  await page.getByText("Save changes", { exact: true }).click();
  await expect(page.getByText("Unsaved changes")).toHaveCount(0);
  await page.goto("/financial-reports");
  await page.getByRole("tab", { name: "Custom Reports" }).click();
  await page
    .getByRole("button", { name: "Actions for " + name, exact: true })
    .click();
  await page.getByText("Duplicate", { exact: true }).click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Copy of " + name }),
  ).toBeVisible();
  for (const title of ["Copy of " + name, name]) {
    await page
      .getByRole("button", { name: "Actions for " + title, exact: true })
      .click();
    await page.getByText("Delete", { exact: true }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(
      page.getByRole("link", { name: title, exact: true }),
    ).toHaveCount(0);
  }
});

test("save a shared profit and loss report with a relative period" /** Verify that opening the report recalculates dates and keeps visibility. */, async ({
  page,
}) => {
  const name = "Prior month " + Date.now();
  await page.goto("/financial-reports/profit-loss-sheet");
  await page.getByRole("button", { name: "Customize Report" }).click();
  await page.locator("#report-date-range").selectOption("last_month");
  await page.getByRole("button", { name: "Calculate report" }).click();
  await expect(page).toHaveURL(/dateRange=last_month/);
  await page.getByRole("button", { name: "Save as custom report" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[name="name"]').fill(name);
  await dialog
    .locator('select[name="visibility"]')
    .selectOption("organization");
  const response = page.waitForResponse(
    /** Inspect the stored preset before the page navigates. */
    (r) =>
      r.url().endsWith("/api/custom-reports") &&
      r.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  const saved = (await response).request().postDataJSON();
  expect(saved.visibility).toBe("organization");
  expect(saved.configuration.date_range).toBe("last_month");
  expect(saved.configuration.from_date).toBeUndefined();
  await expect(page.getByTitle(name)).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("Unsaved changes")).toHaveCount(0);
  await page.goto("/financial-reports");
  await page.getByRole("tab", { name: "Custom Reports" }).click();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("Everyone in organization");
  await row.getByRole("button").click();
  await page.getByText("Edit details", { exact: true }).click();
  await dialog.locator('select[name="visibility"]').selectOption("private");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toContainText("Only me");
  await row.getByRole("button").click();
  await page.getByText("Delete", { exact: true }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(row).toHaveCount(0);
});
