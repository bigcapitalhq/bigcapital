import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  const reconciliation = {
    id: 42,
    account_id: 101,
    status: "in_progress",
    is_in_progress: true,
    start_date: "2026-01-01",
    end_date: "2026-01-31",
    beginning_balance: 100,
    ending_balance: 175,
    formatted_beginning_balance: "$100.00",
    formatted_ending_balance: "$175.00",
  };
  const transactions = [
    {
      key: "deposit:1",
      formatted_date: "Jan 10, 2026",
      transaction_type_label: "Deposit",
      reference_number: "DEP-1",
      note: "Client payment",
      debit: 100,
      credit: 0,
      formatted_debit: "$100.00",
      status: "matched",
      is_checked: true,
    },
    {
      key: "payment:2",
      formatted_date: "Jan 12, 2026",
      transaction_type_label: "Expense",
      transaction_number: "PAY-2",
      note: "Bank fee",
      debit: 0,
      credit: 25,
      formatted_credit: "$25.00",
      status: "manual",
      is_checked: false,
    },
  ];
  const meta = { account_name: "Checking", currency_code: "USD" };
  await page.route(
    (url) => url.pathname === "/api/banking/reconciliations",
    (route) => route.fulfill({ json: { data: [reconciliation], meta } }),
  );
  await page.route("/api/banking/reconciliations/42", (route) =>
    route.fulfill({
      json: {
        reconciliation,
        transactions,
        meta: { ...meta, changed_transactions: [] },
      },
    }),
  );
});

test("reconciliation tracks individual and bulk selection against the statement balance", async ({
  page,
}) => {
  await page.goto("/reconcile/101/42");
  const table = page.getByTestId("reconciliation-transactions-table");
  const selections = table.getByRole("checkbox", {
    name: "Select transaction",
    exact: true,
  });
  const deposit = selections.first();
  const payment = selections.last();
  const selectAll = page.getByRole("checkbox", {
    name: "Select all transactions",
  });
  const finish = page.getByTestId("finish-reconciliation");

  await expect(table).toBeVisible({ timeout: 30_000 });
  await expect(selections).toHaveCount(2);
  await expect(table.getByText("Status", { exact: true })).toBeVisible();
  await expect(table.getByText("Matched")).toBeVisible();
  await expect(table.getByText("PAY-2")).toBeVisible();
  await expect(deposit).toBeChecked();
  await expect(payment).not.toBeChecked();
  await expect(selectAll).toHaveJSProperty("indeterminate", true);
  await expect(finish).toBeDisabled();

  await payment.press("Space");
  await expect(selectAll).toBeChecked();
  await expect(selectAll).toHaveJSProperty("indeterminate", false);
  await expect(finish).toBeEnabled();

  await table.locator("label").filter({ has: selectAll }).click();
  await expect(selectAll).not.toBeChecked();
  await expect(selectAll).toHaveJSProperty("indeterminate", false);
  await expect(deposit).not.toBeChecked();
  await expect(payment).not.toBeChecked();
  await expect(finish).toBeDisabled();

  await selectAll.press("Space");
  await expect(deposit).toBeChecked();
  await expect(payment).toBeChecked();
  await expect(finish).toBeEnabled();
});

test("reconciliation history shows only cleared transactions without selection or status", async ({
  page,
}) => {
  await page.goto("/bank-accounts/101/reconciliations/42");
  const table = page.getByTestId("reconciliation-transactions-table");
  await expect(table.getByText("Client payment")).toBeVisible({
    timeout: 30_000,
  });
  await expect(table.getByText("$100.00")).toBeVisible();
  await expect(table.getByText("Bank fee")).toHaveCount(0);
  await expect(table.getByRole("checkbox")).toHaveCount(0);
  await expect(table.getByText("Status")).toHaveCount(0);
  await expect(table.getByText("Matched")).toHaveCount(0);
});
