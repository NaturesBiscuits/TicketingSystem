import { test, expect } from "@playwright/test";

test("login rejects invalid credentials and offers no demo role", async ({
  page,
}) => {
  await page.route("**/auth/v1/token?grant_type=password", (route) =>
    route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({
        code: "invalid_credentials",
        message: "Invalid login credentials",
      }),
    }),
  );
  await page.goto("/login");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await page.getByLabel("Email address").fill("invalid@example.com");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Invalid login credentials",
  );
  await expect(page).toHaveURL(/\/login$/);
});

test("registration confirms email codes and handles invalid codes", async ({
  page,
}, testInfo) => {
  await page.route("**/auth/v1/signup**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "00000000-0000-4000-8000-000000000001",
        aud: "authenticated",
        role: "authenticated",
        email: "new@example.com",
        app_metadata: { provider: "email", providers: ["email"] },
        user_metadata: { name: "New Customer" },
        identities: [],
        created_at: new Date().toISOString(),
      }),
    }),
  );
  await page.goto("/register");
  await page.getByLabel("Full name").fill("New Customer");
  await page.getByLabel("Email address").fill("new@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Test-password1!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByLabel("Email address")).toHaveValue("new@example.com");
  await expect(page.getByLabel("Confirmation code")).toHaveAttribute(
    "autocomplete",
    "one-time-code",
  );
  await expect(page.getByLabel("Confirmation code")).toHaveAttribute(
    "maxlength",
    "8",
  );
  await expect(page.getByLabel("Confirmation code")).toHaveAttribute(
    "pattern",
    "[0-9]{8}",
  );
  await expect(page.getByRole("timer")).toHaveText(/^(10:00|9:[0-5]\d)$/);
  await expect(
    page.getByRole("button", { name: /Resend code in/ }),
  ).toBeDisabled();
  await page.screenshot({
    path: testInfo.outputPath("email-verification-desktop.png"),
    fullPage: true,
  });

  // A reload must retain the original request time, never restart the expiry.
  const sentAt = await page.evaluate(
    () =>
      JSON.parse(sessionStorage.getItem("ticketing-email-confirmation")!)
        .sentAt,
  );
  await page.reload();
  expect(
    await page.evaluate(
      () =>
        JSON.parse(sessionStorage.getItem("ticketing-email-confirmation")!)
          .sentAt,
    ),
  ).toBe(sentAt);

  await page.route("**/auth/v1/verify", (route) =>
    route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({
        code: "otp_expired",
        message: "Token has expired or is invalid",
      }),
    }),
  );
  await page.getByLabel("Confirmation code").fill("01234567");
  await expect(page.getByLabel("Confirmation code")).toHaveValue("01234567");
  const verificationRequest = page.waitForRequest(
    (request) =>
      request.url().endsWith("/auth/v1/verify") && request.method() === "POST",
  );
  await page.getByRole("button", { name: "Confirm email" }).click();
  expect((await verificationRequest).postDataJSON()).toMatchObject({
    token: "01234567",
    type: "email",
  });
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "incorrect or has expired",
  );
  await expect(page).toHaveURL(/\/verify-email$/);
  await page.setViewportSize({ width: 320, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("email-verification-mobile.png"),
    fullPage: true,
  });
});

test("invalid email links explain how to recover", async ({ page }) => {
  await page.goto("/auth/confirm?type=email");
  await expect(page).toHaveURL(/\/login\?error=auth_link$/);
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "invalid or expired",
  );
});
