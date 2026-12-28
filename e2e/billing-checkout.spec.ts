import { expect, test, type Page, type Route } from "@playwright/test";
import { fillNewExpenseForm, waitForExpensesPage } from "./_expenses";

const monthly = {
  slug: "go-monthly",
  interval: "month",
  interval_count: 1,
  amount: 20,
  amount_formatted: "$20",
};
const annual = {
  slug: "go-annually",
  interval: "year",
  interval_count: 1,
  amount: 180,
  amount_formatted: "$180",
};

/**
 * Builds the current plan as returned by the subscriptions API.
 */
function activeGo(price: typeof monthly) {
  return {
    slug: "main",
    active: true,
    status: "active",
    stripe_status: "active",
    status_formatted: "Active",
    cancel_at_period_end: 0,
    plan_name: "Go",
    plan_slug: price.slug,
    plan_period: price.interval,
    plan_price: price.amount,
    plan_price_currency: "USD",
    plan_price_formatted: price.amount_formatted,
    ends_at:
      price.interval === "year"
        ? "2027-12-20T00:00:00Z"
        : "2027-01-20T00:00:00Z",
    ends_at_formatted:
      price.interval === "year" ? "Dec 20, 2027" : "Jan 20, 2027",
  };
}

interface BillingOptions {
  prices?: (typeof monthly)[];
  features?: { text: string }[];
  subscription?: ReturnType<typeof activeGo>;
  freeTransactions?: { used: number; limit: number };
}

/**
 * Mocks Cloud billing on any deployment and blocks unexpected provider calls.
 */
async function mockBilling(
  page: Page,
  {
    prices = [monthly, annual],
    features = [],
    subscription,
    freeTransactions,
  }: BillingOptions = {},
) {
  await page.route(
    "**/api/dashboard/boot",
    /**
     * Enables the Cloud billing page on either deployment.
     */
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: { ...(await response.json()), is_bigcapital_cloud: true },
      });
    },
  );
  await page.route(
    "**/api/subscription/**",
    /**
     * Prevents any unmocked action from reaching Stripe.
     */
    (route) => route.abort(),
  );
  await page.route(
    "**/api/subscription",
    /**
     * Simulates an organization with or without a subscription on each refetch.
     */
    (route) =>
      route.fulfill({
        json: {
          subscriptions: subscription ? [subscription] : [],
          free_transactions: freeTransactions,
        },
      }),
  );
  await page.route(
    "**/api/subscription/plans",
    /**
     * Offers the specified Go prices without a Stripe account.
     */
    (route) =>
      route.fulfill({
        json: { plans: [{ slug: "go", name: "Go", features, prices }] },
      }),
  );
}

/**
 * Open billing with a mocked subscription and plan catalog.
 */
async function openBilling(page: Page, options?: BillingOptions) {
  await mockBilling(page, options);
  await Promise.all([
    page.waitForResponse("**/api/subscription/plans"),
    page.goto("/preferences/billing"),
  ]);
}

/**
 * Locate the allowance bar independently of any checkout loading indicators.
 */
function transactionUsageBar(page: Page) {
  return page.getByRole("progressbar", { name: "Free transactions" });
}

/**
 * Check that the visible transaction counts agree with the accessible progress bar.
 */
async function expectTransactionUsage(
  page: Page,
  { used, limit }: NonNullable<BillingOptions["freeTransactions"]>,
) {
  const usage = `${used} of ${limit} free transactions used`;
  const remaining = `${limit - used} remaining`;
  const bar = transactionUsageBar(page);
  await expect(page.getByText(usage, { exact: true })).toBeVisible();
  await expect(page.getByText(remaining, { exact: true })).toBeVisible();
  await expect(bar).toBeVisible();
  await expect(bar).toHaveAttribute(
    "aria-valuenow",
    String(Math.round((used / limit) * 100)),
  );
  await expect(bar).toHaveAttribute("aria-valuetext", `${usage}, ${remaining}`);
}

/** Show the entire allowance on a phone before the first transaction. */
test("free organizations start with an empty transaction bar on mobile", async ({
  page,
}) => {
  const freeTransactions = { used: 0, limit: 15 };
  await page.setViewportSize({ width: 390, height: 844 });
  await openBilling(page, { freeTransactions });
  await expectTransactionUsage(page, freeTransactions);
  await expect(transactionUsageBar(page)).toBeInViewport({ ratio: 1 });
});

/** Both account menus should open Billing with the latest transaction usage. */
test("Upgrade to Go opens billing from the account and organization menus", async ({
  page,
}) => {
  const freeTransactions = { used: 0, limit: 15 };
  await mockBilling(page, { freeTransactions });
  for (const trigger of [
    ".dashboard__topbar-user button",
    ".sidebar__head-organization button.title",
  ]) {
    await page.goto("/");
    await page.locator(trigger).click();
    const upgrade = page.getByRole("menuitem", { name: "Upgrade to Go" });
    await expect(upgrade).toBeVisible();
    await expect(
      page
        .getByRole("menuitem")
        .filter({ hasText: /^(Logout|Upgrade to Go)$/ }),
    ).toHaveText(["Logout", "Upgrade to Go"]);
    // Another posting can consume a slot while the dashboard query is cached.
    freeTransactions.used += 1;
    await upgrade.click();
    await expect(page).toHaveURL(/\/preferences\/billing$/);
    await expect(page.getByRole("region", { name: "Go plan" })).toBeVisible();
    await expectTransactionUsage(page, freeTransactions);
    await expect(
      page.getByText(
        "Each transaction counts once. Deleting a counted transaction frees one slot.",
      ),
    ).toBeVisible();
    await expect(page.getByText(/read-only access/)).toHaveCount(0);
  }
});

/** Explain why the entire posting failed and preserve the form while reviewing Billing. */
test("an expense over the transaction limit keeps the unsaved form open", async ({
  page,
}) => {
  const freeTransactions = { used: 14, limit: 15 };
  await mockBilling(page, { freeTransactions });
  await page.goto("/expenses");
  await waitForExpensesPage(page);
  await fillNewExpenseForm(page, {
    referenceNo: "TRANSACTION-LIMIT",
    amount: 14,
  });
  await page.route(
    "**/api/expenses",
    /**
     * Simulate another user using the final slot just before this transaction posts.
     */
    (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      freeTransactions.used = 15;
      return route.fulfill({
        status: 400,
        json: {
          errors: [
            {
              type: "ORGANIZATION.SUBSCRIPTION.TRANSACTION_LIMIT_REACHED",
              payload: { ...freeTransactions, requested: 1 },
            },
          ],
        },
      });
    },
  );
  const refreshed = page.waitForResponse("**/api/subscription");
  await page.getByRole("button", { name: "Save and Publish" }).click();
  await expect(page.getByText(/0 of 15 free transactions left/)).toBeVisible();
  await expect(
    page.locator('a[href="/preferences/billing"][target="_blank"]'),
  ).toHaveText("Billing");
  await expect(page.getByTestId("expense-reference-no-input")).toHaveValue(
    "TRANSACTION-LIMIT",
  );
  const usage = await (await refreshed).json();
  expect(usage.free_transactions.used).toBe(15);
});

/** Keep the full allowance visible even if the price catalog is unavailable. */
test("free organizations can see their usage without a Go price", async ({
  page,
}) => {
  const freeTransactions = { used: 15, limit: 15 };
  await openBilling(page, { freeTransactions, prices: [] });
  await expectTransactionUsage(page, freeTransactions);
  await expect(page.getByText(/Upgrade to Go for unlimited/)).toBeVisible();
  await expect(
    page.getByText(/Billing information is unavailable/),
  ).toBeVisible();
});

/** Preserve read-only messaging when a previously paid subscription has ended. */
test("expired Go subscriptions do not get a fresh transaction allowance", async ({
  page,
}) => {
  await openBilling(page, {
    subscription: {
      ...activeGo(monthly),
      active: false,
      status: "canceled",
      stripe_status: "canceled",
    },
  });
  await expect(page.getByText(/read-only access/)).toBeVisible();
  await expect(page.getByText(/free transactions used/)).toHaveCount(0);
  await expect(transactionUsageBar(page)).toHaveCount(0);
});

/** Subscribers should see plan management without another upgrade prompt. */
test("active Go subscribers have no upgrade item in their profile", async ({
  page,
}) => {
  await openBilling(page, { subscription: activeGo(annual) });
  await page.locator(".preferences-topbar__user button").click();
  await expect(page.getByRole("menuitem", { name: "Logout" })).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Upgrade to Go" }),
  ).toHaveCount(0);
});

/**
 * Locate the billing cycle radio group and its options, including the annual discount.
 */
function billingCycleControls(page: Page) {
  const group = page.getByRole("radiogroup", { name: "Billing cycle" });
  return {
    group,
    annualOption: group.getByRole("radio", {
      name: "Annual −25%",
      exact: true,
    }),
    monthlyOption: group.getByRole("radio", { name: "Monthly" }),
  };
}

for (const [cycle, price] of Object.entries({ annual, monthly })) {
  /** Verifies the Go button shows progress until checkout can open directly. */
  test(`Subscribe to Go waits for the ${cycle} checkout URL before opening a tab`, async ({
    page,
    context,
  }) => {
    await openBilling(page);
    const checkout = Promise.withResolvers<Route>();
    await page.route(
      "**/api/subscription/stripe/checkout_session",
      checkout.resolve,
    );
    const url = "https://checkout.example.test/session";
    await context.route(
      url,
      /**
       * Serves the checkout destination locally.
       */
      (route) => route.fulfill({ body: "Checkout" }),
    );

    const { annualOption, monthlyOption } = billingCycleControls(page);
    await expect(annualOption).toBeChecked();
    await expect(monthlyOption).not.toBeChecked();
    await expect(page.getByText("$20", { exact: true })).toHaveCount(0);
    await expect(page.getByText("$15", { exact: true })).toBeVisible();
    await expect(page.getByText(/\$180 billed annually/i)).toBeVisible();
    await expect(page.getByText(/Save \$60/i)).toBeVisible();
    await expect(annualOption).toBeVisible();
    await expect(page.getByText("$180 / year", { exact: true })).toBeVisible();
    if (cycle === "monthly") {
      await annualOption.press("ArrowLeft");
      await expect(monthlyOption).toBeFocused();
      await expect(monthlyOption).toBeChecked();
      await expect(annualOption).not.toBeChecked();
      await expect(annualOption).toBeVisible();
      await expect(page.getByText("$20", { exact: true })).toBeVisible();
      await expect(page.getByText(/Billed monthly/i)).toBeVisible();
      await expect(page.getByText("$15", { exact: true })).toHaveCount(0);
      await expect(page.getByText(/\$180/)).toHaveCount(0);
      await expect(
        page.getByText("$20 / month", { exact: true }),
      ).toBeVisible();
    }

    const subscribe = page
      .getByRole("button")
      .filter({ hasText: "Subscribe to Go" });
    await subscribe.click();
    const route = await checkout.promise;
    expect(route.request().postDataJSON()).toEqual({ plan_slug: price.slug });
    await expect(monthlyOption).toBeDisabled();
    await expect(annualOption).toBeDisabled();
    await expect(subscribe).toBeDisabled();
    await expect(subscribe.getByRole("progressbar")).toBeVisible();
    expect(context.pages()).toHaveLength(1);

    const popup = page.waitForEvent("popup");
    await route.fulfill({ json: { url } });
    await expect(await popup).toHaveURL(url);
    await expect(page).toHaveURL(/\/preferences\/billing$/);
    await expect(subscribe).toBeEnabled();
    await expect(monthlyOption).toBeEnabled();
    await expect(annualOption).toBeEnabled();
  });
}

/** Check the Arabic checkout labels, benefit hint, and recurring price in both cycles. */
test("Arabic Go checkout updates the billing summary in right-to-left mode", async ({
  page,
}) => {
  await mockBilling(page);
  await page.goto("/preferences/billing?lang=ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  const cycle = page.getByRole("radiogroup", { name: "دورة الفوترة" });
  const summary = page.locator('[aria-live="polite"] strong');
  await expect(cycle.getByRole("radio", { name: /سنوي/ })).toBeChecked();
  await expect(summary).toContainText(/سنة|عام|سنوي/);
  await expect(page.getByText("لكل مؤسسة", { exact: true })).toBeVisible();
  const hint = page.getByRole("button", { name: "حول المؤسسات" });
  await hint.hover();
  await expect(page.getByRole("tooltip")).toContainText("عدد غير محدود");
  await expect(hint).toHaveAccessibleDescription(/عدد غير محدود/);

  const monthlyOption = cycle.getByRole("radio", { name: "شهري" });
  await monthlyOption.click();
  await expect(monthlyOption).toBeChecked();
  await expect(summary).toContainText("شهر");
  await expect(
    page.getByRole("button", { name: "الاشتراك في Go" }),
  ).toBeEnabled();
});

/** Use the client locale for subscription terms and preserve custom catalog text. */
test("Arabic plan details translate renewal dates, plan features and cycle changes", async ({
  page,
}) => {
  await mockBilling(page, {
    subscription: activeGo(monthly),
    features: [{ text: "Unlimited Bills" }, { text: "Custom add-on" }],
  });
  await page.goto("/preferences/billing?lang=ar");
  await expect(page.getByText(/يتجدد الاشتراك في.*يناير/)).toBeVisible();
  await expect(page.getByText("نشط", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "تفاصيل الخطة" }).click();
  const details = page.getByRole("dialog", { name: /Bigcapital Go/ });
  await expect(details.getByRole("listitem")).toHaveText([
    "فواتير شراء غير محدودة",
    "Custom add-on",
  ]);
  await details.getByRole("button", { name: "اغلاق" }).click();
  await page
    .getByRole("button", { name: /التبديل إلى الفوترة السنوية/ })
    .click();
  const change = page.getByRole("dialog", { name: /تغيير دورة الفوترة/ });
  await expect(change.getByRole("definition")).toHaveText([/شهر/, /سنة/]);
  await change.getByRole("button", { name: "رجوع" }).click();
  await expect(change).toBeHidden();
});

/** Offers only the available price and lets the subscriber retry after failure. */
test("monthly-only checkout stays on Billing when session creation fails", async ({
  page,
  context,
}) => {
  await openBilling(page, { prices: [monthly] });
  const checkout = Promise.withResolvers<Route>();
  await page.route(
    "**/api/subscription/stripe/checkout_session",
    checkout.resolve,
  );
  const subscribe = page.getByRole("button", { name: "Subscribe to Go" });
  await expect(subscribe).toBeEnabled();
  await expect(page.getByText("$20", { exact: true })).toBeVisible();
  await expect(billingCycleControls(page).group).toHaveCount(0);
  await subscribe.click();
  const route = await checkout.promise;
  expect(route.request().postDataJSON()).toEqual({ plan_slug: monthly.slug });
  await route.fulfill({ status: 400, json: { errors: [] } });
  await expect(page.getByText(/Unable to start the checkout/i)).toBeVisible();
  await expect(subscribe).toBeEnabled();
  expect(context.pages()).toHaveLength(1);
});

/** Requires confirmation and refreshes the active subscription after a cycle change. */
test("active Go subscribers can review and switch to annual billing", async ({
  page,
}) => {
  const subscription = activeGo(monthly);
  const changes: unknown[] = [];
  await openBilling(page, { subscription });
  await page.route(
    "**/api/subscription/change",
    /**
     * Reflects the confirmed plan on the next subscription fetch.
     */
    async (route) => {
      changes.push(route.request().postDataJSON());
      Object.assign(subscription, activeGo(annual));
      await route.fulfill({ json: { message: "Plan changed" } });
    },
  );
  const change = page.getByRole("button", { name: /Switch to annual/i });
  await expect(change).toContainText("$60");
  await expect(transactionUsageBar(page)).toHaveCount(0);
  await change.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("$180");
  await expect(dialog).toContainText(/prorat/i);
  expect(changes).toHaveLength(0);
  await dialog.getByRole("button", { name: "Switch to annual" }).click();
  await expect(
    page.getByRole("button", { name: /Switch to monthly/i }),
  ).toBeVisible();
  expect(changes).toEqual([{ plan_slug: annual.slug }]);
  await expect(page.getByText(/Dec 20, 2027/)).toBeVisible();
});

/** Uses the customer's actual monthly rate when comparing annual costs. */
test("a grandfathered $10 monthly plan does not claim annual savings", async ({
  page,
}) => {
  await openBilling(page, {
    subscription: activeGo({ ...monthly, amount: 10, amount_formatted: "$10" }),
  });
  const change = page.getByRole("button", { name: /Switch to annual/i });
  await expect(change).toBeVisible();
  await expect(change).not.toContainText(/save/i);
  await change.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("$10 / month");
  await expect(dialog).toContainText("$180 / year");
  await expect(dialog).not.toContainText(/save/i);
});

/** Preserves the remaining paid period when cancellation has already been scheduled. */
test("a scheduled cancellation offers resume instead of another subscription", async ({
  page,
}) => {
  const subscription = { ...activeGo(annual), cancel_at_period_end: 1 };
  await openBilling(page, { subscription });
  await page.route(
    "**/api/subscription/resume",
    /**
     * Keep the annual price when restoring renewal.
     */
    (route) => {
      subscription.cancel_at_period_end = 0;
      return route.fulfill({ json: {} });
    },
  );
  await page.route(
    "**/api/subscription/cancel",
    /**
     * Leave access active until the end of the period.
     */
    (route) => {
      subscription.cancel_at_period_end = 1;
      return route.fulfill({ json: {} });
    },
  );
  await expect(
    page.getByRole("button", { name: "Resume subscription" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", {
      name: /Subscribe to Go|Switch to monthly|Cancel subscription/i,
    }),
  ).toHaveCount(0);
  const dialog = page.getByRole("alertdialog");
  await page.getByRole("button", { name: "Resume subscription" }).click();
  await expect(dialog).toContainText("$180 per year");
  await dialog.getByRole("button", { name: "Resume subscription" }).click();
  await expect(page.getByText(/Renews on Dec 20, 2027/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel subscription" }).click();
  await expect(dialog).toContainText("Dec 20, 2027");
  await dialog.getByRole("button", { name: "Cancel subscription" }).click();
  await expect(page.getByText(/Cancels on Dec 20, 2027/)).toBeVisible();
});

/** Delinquent subscriptions must resolve payment in Stripe instead of buying again. */
test("unpaid accounts use the Stripe billing portal", async ({
  page,
  context,
}) => {
  await openBilling(page, {
    subscription: {
      ...activeGo(monthly),
      status: "past_due",
      stripe_status: "unpaid",
      active: false,
    },
  });
  const url = "https://billing.example.test/customer";
  await context.route(
    url,
    /**
     * Serve the mock portal without external traffic.
     */
    (route) => route.fulfill({ body: "Billing portal" }),
  );
  const portal = Promise.withResolvers<Route>();
  await page.route("**/api/subscription/stripe/portal_session", portal.resolve);
  await page.getByRole("button", { name: "Update payment method" }).click();
  const request = await portal.promise;
  expect(context.pages()).toHaveLength(1);
  await expect(
    page.getByRole("button", { name: /Subscribe to Go|Switch to annual/i }),
  ).toHaveCount(0);
  const popup = page.waitForEvent("popup");
  await request.fulfill({ json: { url } });
  await expect(await popup).toHaveURL(url);
});

/** Keeps both prices and checkout reachable when switching cycles on a phone. */
test("mobile billing switches the displayed price in both directions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBilling(page);
  const { annualOption, monthlyOption } = billingCycleControls(page);
  const subscribe = page.getByRole("button", { name: "Subscribe to Go" });
  await expect(monthlyOption).toBeInViewport({ ratio: 1 });
  await expect(annualOption).toBeInViewport({ ratio: 1 });
  await monthlyOption.click();
  await expect(monthlyOption).toBeChecked();
  await expect(annualOption).not.toBeChecked();
  await expect(annualOption).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("$20 / month", { exact: true })).toBeVisible();
  await expect(subscribe).toBeInViewport({ ratio: 1 });
  await annualOption.click();
  await expect(annualOption).toBeChecked();
  await expect(monthlyOption).not.toBeChecked();
  await expect(page.getByText("$180 / year", { exact: true })).toBeVisible();
  await expect(page.getByText("$20 / month", { exact: true })).toHaveCount(0);
  await expect(subscribe).toBeInViewport({ ratio: 1 });
});

/** Verify that a narrow viewport keeps the only available checkout offer reachable. */
test("annual-only billing fits the mobile preferences view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBilling(page, { prices: [annual] });
  await expect(page.getByText(/\$180 billed annually/i)).toBeVisible();
  await expect(billingCycleControls(page).group).toHaveCount(0);
  await expect(page.getByText(/Save \$/i)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Subscribe to Go" }),
  ).toBeInViewport({ ratio: 1 });
});
