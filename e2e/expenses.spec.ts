import { test, expect, type Locator, type Page } from '@playwright/test';
import { faker } from '@faker-js/faker';
import {
  createExpense,
  fillNewExpenseForm,
  waitForExpensesPage,
  waitForExpenseFormPage,
} from './_expenses';

const referenceNo = () => `EXP-${faker.string.alphanumeric(6).toUpperCase()}`;

const expenseAmount = () => faker.number.int({ min: 1000, max: 50000 });

/**
 * Filters the expenses table by the given reference no and returns the
 * matching row locator. The reference no is unique per test, so the filtered
 * table holds a single row.
 */
async function filterExpensesByRef(page: Page, refNo: string) {
  await page.getByRole('button', { name: /filter|filters applied/i }).click();
  await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === '/api/expenses' &&
        Boolean(
          url.searchParams.get('stringified_filter_roles')?.includes(refNo),
        ) &&
        response.ok()
      );
    }),
    page.getByPlaceholder('Value').first().fill(refNo),
  ]);

  const rows = page.getByTestId('expense-row');
  await expect(rows).toHaveCount(1);

  // Close the filter popover before interacting with the table.
  await page.keyboard.press('Escape');

  return rows.first();
}

/**
 * Deletes the given expense row through the context menu and expects the
 * success toast.
 */
async function deleteExpenseViaRow(page: Page, row: Locator) {
  await row.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete Expense' }).click();

  await expect(page.getByTestId('expense-delete-alert')).toBeVisible();
  await page
    .getByRole('alertdialog')
    .filter({ has: page.getByTestId('expense-delete-alert') })
    .getByRole('button', { name: 'Delete' })
    .click();

  await expect(
    page.getByText('The expense has been deleted successfully'),
  ).toBeVisible({ timeout: 15_000 });
}

test.describe('expenses', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/expenses');
  });

  test('should show the expenses page.', async ({ page }) => {
    await waitForExpensesPage(page);

    await expect(
      page.getByRole('button', { name: 'New Expense' }).first(),
    ).toBeVisible();
  });

  test('should validate the required fields of the new expense form.', async ({
    page,
  }) => {
    await waitForExpensesPage(page);

    await page.getByRole('button', { name: 'New Expense' }).first().click();
    await waitForExpenseFormPage(page, 'New Expense');

    await page.getByRole('button', { name: 'Save and Publish' }).click();

    await expect(
      page.getByText('Payment account is a required field'),
    ).toBeVisible({ timeout: 15_000 });
  });

  test('should create an expense successfully.', async ({ page }) => {
    await waitForExpensesPage(page);

    const ref = referenceNo();
    const amount = expenseAmount();

    await createExpense(page, { referenceNo: ref, amount });
    await filterExpensesByRef(page, ref);
  });

  test('reuses the expense submission when the first response is lost', async ({
    page,
  }) => {
    const ref = referenceNo();
    const attempts: { key?: string; status: number; id?: number }[] = [];

    await page.route('**/api/expenses', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') {
        await route.fallback();
        return;
      }

      const response = await route.fetch();
      attempts.push({
        key: request.headers()['idempotency-key'],
        status: response.status(),
        id: (await response.json()).id,
      });

      if (attempts.length === 1) {
        await route.abort();
      } else {
        await route.fulfill({ response });
      }
    });

    await waitForExpensesPage(page);
    await fillNewExpenseForm(page, {
      referenceNo: ref,
      amount: expenseAmount(),
    });
    const save = page.getByRole('button', { name: 'Save and Publish' });
    await save.click();

    await expect.poll(() => attempts.length).toBe(1);
    expect(attempts[0]).toMatchObject({
      key: expect.any(String),
      status: 201,
      id: expect.any(Number),
    });

    await expect(save).toBeEnabled();
    await save.click();

    await waitForExpensesPage(page);
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
    await filterExpensesByRef(page, ref);
  });

  test('should edit an expense successfully.', async ({ page }) => {
    await waitForExpensesPage(page);

    const ref = referenceNo();
    const newRef = referenceNo();
    const amount = expenseAmount();

    await createExpense(page, { referenceNo: ref, amount });

    const row = await filterExpensesByRef(page, ref);
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit Expense' }).click();

    await waitForExpenseFormPage(page, 'Edit Expense');
    await expect(page.getByTestId('expense-reference-no-input')).toHaveValue(
      ref,
      { timeout: 30_000 },
    );

    await page.getByTestId('expense-reference-no-input').fill(newRef);
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(
      page.getByText(/The expense #\d+ has been edited successfully\./),
    ).toBeVisible({ timeout: 15_000 });

    await waitForExpensesPage(page);

    await filterExpensesByRef(page, newRef);

    // The previous reference no should no longer match any expense.
    await page.getByRole('button', { name: /filter|filters applied/i }).click();
    await page.getByPlaceholder('Value').first().fill(ref);
    await expect(page.getByTestId('expense-row')).toHaveCount(0, {
      timeout: 15_000,
    });
  });

  test('should delete an expense successfully.', async ({ page }) => {
    await waitForExpensesPage(page);

    const ref = referenceNo();
    const amount = expenseAmount();

    await createExpense(page, { referenceNo: ref, amount });

    const row = await filterExpensesByRef(page, ref);
    await deleteExpenseViaRow(page, row);

    await expect(page.getByTestId('expense-row')).toHaveCount(0, {
      timeout: 15_000,
    });
  });
});
