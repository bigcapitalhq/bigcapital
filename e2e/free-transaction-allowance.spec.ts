import { expect, test, type APIResponse } from "@playwright/test";
import {
  createCustomerViaApi,
  createDeliveredInvoiceViaApi,
  createExpenseViaApi,
  createItemViaApi,
  createOpenedBillViaApi,
  createVendorViaApi,
  findItemIdByName,
  findCustomerIdByName,
  findVendorIdByName,
  fetchAccounts,
  formatLocalDate,
  readApiAuth,
  type ApiAuth,
} from "./_api";
import { createOnboardedUser } from "./_auth";

const apiBase = process.env.PLAYWRIGHT_TEST_API_URL || "http://localhost:3000";
const journals = `${apiBase}/api/manual-journals`;

/**
 * Sends each request in the named organization's authenticated context.
 */
function headersFor(session: Pick<ApiAuth, "accessToken" | "organizationId">) {
  return {
    authorization: `Bearer ${session.accessToken}`,
    "organization-id": session.organizationId,
  };
}

/**
 * Checks a rejected single posting reports the exhausted allowance.
 */
async function expectLimit(response: APIResponse, limit: number) {
  expect(response.status()).toBe(400);
  expect((await response.json()).errors[0]).toMatchObject({
    type: "ORGANIZATION.SUBSCRIPTION.TRANSACTION_LIMIT_REACHED",
    payload: { used: limit, requested: 1, limit },
  });
}

/** Exercises the free allowance through ordinary posting, deletion and billing endpoints. */
test("Cloud organizations enforce the configured allowance and restore slots after deletion", async ({
  request,
}) => {
  test.setTimeout(300_000);
  const boot = await request.get(`${apiBase}/api/dashboard/boot`, {
    headers: headersFor(readApiAuth()),
  });
  await expect(boot).toBeOK();
  test.skip(!(await boot.json()).is_bigcapital_cloud, "Cloud billing only");

  const session = await createOnboardedUser(apiBase);
  const headers = headersFor(session);
  const auth = { ...session, tenantId: String(session.tenantId) };
  const accounts = await fetchAccounts(apiBase, auth);

  /**
   * Resolves a seeded ledger account in this tenant.
   */
  function accountId(name: string) {
    const account = accounts.find(
      /**
       * Matches the English chart of accounts used at setup.
       */
      (entry) => entry.name === name,
    );
    if (!account) throw new Error(`Missing account ${name}`);
    return account.id;
  }

  /**
   * Balances one credit against the requested number of separate debit lines.
   */
  function journal(journalNumber: string, lines: number) {
    const debitAccount = accountId("Rent");
    return {
      date: formatLocalDate(),
      journal_number: journalNumber,
      publish: true,
      entries: [
        { index: 1, account_id: accountId("Petty Cash"), credit: lines - 1 },
        ...Array.from(
          { length: lines - 1 },
          /**
           * A multi-line journal still consumes a single transaction.
           */
          (_, i) => ({ index: i + 2, account_id: debitAccount, debit: 1 }),
        ),
      ],
    };
  }

  /**
   * Reads committed usage independently of the posting response.
   */
  async function readUsage(organizationHeaders = headers) {
    const response = await request.get(`${apiBase}/api/subscription`, {
      headers: organizationHeaders,
    });
    await expect(response).toBeOK();
    return (await response.json()).free_transactions;
  }

  const { limit } = await readUsage();
  expect(Number.isInteger(limit)).toBe(true);
  expect(limit).toBeGreaterThanOrEqual(0);

  /**
   * Confirms every organization reports the same limit and its own usage.
   */
  async function expectUsage(used: number, organizationHeaders = headers) {
    expect(await readUsage(organizationHeaders)).toMatchObject({ used, limit });
  }

  for (const operation of ["link-token", "exchange-token"]) {
    const denied = await request.post(
      `${apiBase}/api/banking/plaid/${operation}`,
      {
        headers,
        data: { public_token: "test", institution_id: "test" },
      },
    );
    expect(denied.status()).toBe(400);
    expect((await denied.json()).errors[0].type).toBe(
      "ORGANIZATION.SUBSCRIPTION.PAID_REQUIRED",
    );
  }

  const customer = await createCustomerViaApi(apiBase, auth, {
    displayName: "Customer",
  });
  const vendor = await createVendorViaApi(apiBase, auth, {
    displayName: "Vendor",
  });
  const item = await createItemViaApi(apiBase, auth, {
    type: "service",
    name: "Consulting",
  });
  const itemId =
    item?.id ?? (await findItemIdByName(apiBase, auth, "Consulting"));
  await expectUsage(0);
  // The full scenario needs four documents before the race and reads one page of journals.
  // Use a smaller posting and deletion check outside that range.
  if (limit < 5 || limit > 30) {
    const count = limit > 30 ? 1 : limit;
    const ids: number[] = [];
    for (let i = 0; i < count; i++) {
      const saved = await request.post(journals, {
        headers,
        data: journal(`MJ-${i}`, 2),
      });
      await expect(saved).toBeOK();
      ids.push((await saved.json()).id);
    }
    if (count === limit) {
      await expectLimit(
        await request.post(journals, { headers, data: journal("MJ-OVER", 2) }),
        limit,
      );
    }
    await expectUsage(count);
    for (const id of ids) {
      await expect(
        await request.delete(`${journals}/${id}`, { headers }),
      ).toBeOK();
    }
    await expectUsage(0);
    return;
  }
  await createDeliveredInvoiceViaApi(apiBase, auth, {
    customerId:
      customer?.id ?? (await findCustomerIdByName(apiBase, auth, "Customer")),
    itemId,
    rate: 100,
  });
  await createOpenedBillViaApi(apiBase, auth, {
    vendorId: vendor?.id ?? (await findVendorIdByName(apiBase, auth, "Vendor")),
    itemId,
    rate: 40,
  });
  await expectUsage(2);

  const draft = await request.post(journals, {
    headers,
    data: { ...journal("MJ-DRAFT", 2), publish: false },
  });
  await expect(draft).toBeOK();
  await expectUsage(3);
  const journalId = (await draft.json()).id;
  const journalUrl = `${journals}/${journalId}`;
  await expect(
    await request.patch(`${journalUrl}/publish`, { headers }),
  ).toBeOK();
  await expectUsage(3);

  /**
   * Replaces a published journal's lines, preserving its identity.
   */
  async function resize(lines: number) {
    return request.put(journalUrl, {
      headers,
      data: journal("MJ-DRAFT", lines),
    });
  }
  await expect(await resize(4)).toBeOK();
  await expectUsage(3);
  await createExpenseViaApi(apiBase, auth, {
    referenceNo: "EXP-1",
    amount: 10,
  });
  await expectUsage(4);

  for (let i = 5; i < limit; i++) {
    await expect(
      await request.post(journals, { headers, data: journal(`MJ-${i}`, 3) }),
    ).toBeOK();
  }
  await expectUsage(limit - 1);

  // Only one of the two concurrent postings can claim the final slot.
  const [left, right] = await Promise.all([
    request.post(journals, { headers, data: journal("MJ-LEFT", 2) }),
    request.post(journals, { headers, data: journal("MJ-RIGHT", 2) }),
  ]);
  await expect(left.ok() ? left : right).toBeOK();
  await expectLimit(left.ok() ? right : left, limit);
  await expectUsage(limit);

  await expect(await resize(5)).toBeOK();
  await expectUsage(limit);

  // A deletion preview runs the delete listeners but rolls back its transaction.
  const preview = await request.post(`${journals}/validate-bulk-delete`, {
    headers,
    data: { ids: [journalId] },
  });
  await expect(preview).toBeOK();
  expect((await preview.json()).deletable_ids).toEqual([journalId]);
  await expectUsage(limit);

  const other = await createOnboardedUser(apiBase);
  await expectUsage(0, headersFor(other));
  // Fresh organizations can reuse the exact local document ID, even after the first one hits its limit.
  const otherJournal = await request.post(journals, {
    headers: headersFor(other),
    data: journal("MJ-DRAFT", 2),
  });
  await expect(otherJournal).toBeOK();
  expect((await otherJournal.json()).id).toBe(journalId);
  await expectUsage(1, headersFor(other));
  await expectUsage(limit);

  await expect(await request.delete(journalUrl, { headers })).toBeOK();
  await expectUsage(limit - 1);
  await expectUsage(1, headersFor(other));
  expect((await request.delete(journalUrl, { headers })).status()).toBe(404);
  await expectUsage(limit - 1);

  // A manually entered bank transaction can use the same slot and return it.
  const bankTransactions = `${apiBase}/api/banking/transactions`;
  const cashflow = await request.post(bankTransactions, {
    headers,
    data: {
      date: formatLocalDate(),
      transaction_type: "other_expense",
      description: "Bank expense",
      amount: 15,
      cashflow_account_id: accountId("Petty Cash"),
      credit_account_id: accountId("Rent"),
      publish: true,
    },
  });
  await expect(cashflow).toBeOK();
  await expectUsage(limit);
  await expect(
    await request.delete(`${bankTransactions}/${(await cashflow.json()).id}`, {
      headers,
    }),
  ).toBeOK();
  await expectUsage(limit - 1);

  await expect(
    await request.post(journals, {
      headers,
      data: journal("MJ-REPLACEMENT", 2),
    }),
  ).toBeOK();
  await expectUsage(limit);
  await expectLimit(
    await request.post(journals, { headers, data: journal("MJ-OVER", 2) }),
    limit,
  );
  await expectUsage(limit);
  const list = await request.get(`${journals}?page_size=30`, { headers });
  await expect(list).toBeOK();
  // The invoice, bill and expense account for the three non-journal slots.
  expect((await list.json()).data).toHaveLength(limit - 3);
});
