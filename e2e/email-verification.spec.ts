import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

/** Exercises pending signup even when the shared test server auto-verifies accounts. */
test("waits for email verification before loading the organization", async ({
  page,
}) => {
  const email = "pending@example.org";
  const session = { user_id: 11, tenant_id: 22, organization_id: "new-org" };
  const prematureRequests: string[] = [];
  let verified = false;

  await page.route(
    "**/api/**",
    /** Simulates the account status changing only after a valid confirmation request. */
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      switch (path) {
        case "/api/auth/meta":
          return route.fulfill({ json: { signup_disabled: false } });
        case "/api/auth/signup":
          return route.fulfill({ status: 201, json: session });
        case "/api/auth/signin":
          return route.fulfill({ json: { ...session, access_token: "test" } });
        case "/api/auth/account":
          expect(request.headers().authorization).toBe("Bearer test");
          return route.fulfill({
            json: { id: session.user_id, email, verified },
          });
        case "/api/auth/signup/verify/resend":
          expect(request.headers().authorization).toBe("Bearer test");
          return route.fulfill({ json: { code: 200 } });
        case "/api/auth/signup/verify":
          expect(request.postDataJSON()).toEqual({ email, token: "confirm" });
          verified = true;
          return route.fulfill({ json: { verified } });
      }
      if (!verified) {
        prematureRequests.push(path);
        return route.fulfill({ status: 401, json: {} });
      }
      if (path === "/api/organization/current") {
        return route.fulfill({ json: { is_ready: false } });
      }
      return route.fulfill({ status: 404, json: {} });
    },
  );

  await page.goto("/auth/register");
  const form = page.locator("form");
  await form.getByLabel("First Name").fill("Test");
  await form.getByLabel("Last Name").fill("User");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill("TestPassword123!");
  await form.getByRole("button", { name: "Register" }).click();
  await expect(page).toHaveURL(/\/auth\/register\/verify$/, {
    timeout: 20_000,
  });
  await expect(page.getByText(email)).toBeVisible();

  await page.reload();
  const resend = page.waitForResponse("**/api/auth/signup/verify/resend");
  await page.getByRole("button", { name: "Resend email" }).click();
  expect((await resend).ok()).toBe(true);

  const organization = page.waitForResponse("**/api/organization/current");
  await page.goto(`/auth/email_confirmation?token=confirm&email=${email}`);
  expect((await organization).ok()).toBe(true);
  await expect(
    page.getByRole("heading", { name: "Organization details" }),
  ).toBeVisible({ timeout: 20_000 });
  expect(prematureRequests).toEqual([]);
});
