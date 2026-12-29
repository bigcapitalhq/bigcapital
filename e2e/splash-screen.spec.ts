import { expect, test, type Route } from "@playwright/test";

test("keeps the splash visible until the dashboard is ready", async ({
  page,
}) => {
  // A first visit with the correct language already loaded should not reload.
  await page.context().clearCookies({ name: "locale" });
  const documents: string[] = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documents.push(request.url());
    }
  });

  const auth = Promise.withResolvers<Route>();
  const dashboard = Promise.withResolvers<Route>();
  await page.route("**/api/auth/meta", auth.resolve);
  await page.route("**/api/dashboard/boot", dashboard.resolve);

  // Catch even a single frame of blank content or the router's text fallback.
  await page.addInitScript(() => {
    /**
     * Records any gap between the initial HTML and the dashboard.
     */
    function checkFrame() {
      if (document.querySelector(".dashboard-layout")) return;
      const root = document.getElementById("root");
      const splash = document.getElementById("splash-screen");
      if (root && (!splash || getComputedStyle(splash).opacity !== "1")) {
        performance.mark("missing-splash");
        return;
      }
      requestAnimationFrame(checkFrame);
    }
    requestAnimationFrame(checkFrame);
  });

  const splash = page.getByRole("status", { name: "Loading Bigcapital" });
  const [account, organization] = await Promise.all([
    page.waitForResponse("**/api/auth/account"),
    page.waitForResponse("**/api/organization/current"),
    page.goto("/", { waitUntil: "domcontentloaded" }),
  ]);
  await Promise.all([account.finished(), organization.finished()]);
  const authRequest = await auth.promise;
  await expect(splash).toBeVisible();
  await authRequest.continue();

  const dashboardRequest = await dashboard.promise;
  await expect(splash).toBeVisible();
  await splash.evaluate((element) => {
    /**
     * Count completed fades so the test doesn't depend on sampling a short animation.
     */
    element.addEventListener("transitionend", (event) => {
      if (event.propertyName === "opacity") performance.mark("splash-faded");
    });
  });
  await dashboardRequest.continue();

  await expect(page.getByTestId("dashboard-topbar")).toBeVisible();
  await expect(page.locator("#splash-screen")).toBeHidden();
  await expect(page.locator("#splash-screen")).toHaveCSS(
    "pointer-events",
    "none",
  );
  expect(
    await page.evaluate(
      () => performance.getEntriesByName("splash-faded").length,
    ),
  ).toBe(1);
  expect(documents).toHaveLength(1);
  expect(
    await page.evaluate(
      () => performance.getEntriesByName("missing-splash").length,
    ),
  ).toBe(0);
});

test("skips the splash fade when reduced motion is requested", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByTestId("dashboard-topbar")).toBeVisible();
  const splash = page.locator("#splash-screen");
  await expect(splash).toBeHidden();
  await expect(splash).toHaveCSS("transition-duration", "0s");
});

test("offers a retry if dashboard startup fails", async ({ page }) => {
  const boot = "**/api/dashboard/boot";
  await page.route(boot, (route) => route.fulfill({ status: 500, json: {} }));
  await page.goto("/");

  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".bigcapital-loading")).toBeHidden();
  await page.unroute(boot);
  await retry.click();
  await expect(page.getByTestId("dashboard-topbar")).toBeVisible({
    timeout: 20_000,
  });
});
