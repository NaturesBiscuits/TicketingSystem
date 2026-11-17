import { test, expect } from "@playwright/test";

test("discover, reserve, reload, confirm, and view a ticket", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Explore AFTER HOURS" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("home-desktop.png"),
    fullPage: true,
  });
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Discover" })
    .click();
  await page
    .getByRole("textbox", { name: "Search by event name" })
    .fill("AFTER HOURS");
  await page.getByRole("heading", { name: "AFTER HOURS", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "AFTER HOURS",
  );
  await expect(
    page.getByRole("button", { name: /sold$/ }).first(),
  ).toBeDisabled();
  await page.getByRole("button", { name: /Floor, row A, seat 1,/ }).click();
  await expect(
    page.getByRole("button", { name: /Floor, row A, seat 1,/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({
    path: testInfo.outputPath("seating-desktop.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Reserve seats" }).click();
  await expect(page).toHaveURL(/\/checkout\/reservation-/);
  const expiry = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("ticketing-mock-v1")!).reservations[0]
        .expiresAt as string,
  );
  await page.reload();
  await expect(page.getByRole("timer")).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("ticketing-mock-v1")!).reservations[0]
          .expiresAt,
    ),
  ).toBe(expiry);
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page).toHaveURL(/\/orders\/order-.+\/confirmation/);
  await expect(
    page.getByRole("heading", { name: "YOU’RE GOING." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "View my tickets" }).click();
  await expect(page.getByText("Floor · Row A · Seat 1")).toBeVisible();
  await page.getByRole("button", { name: "View ticket" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByText("Demo QR placeholder · Not valid for entry"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("cancel releases the selected seat", async ({ page }) => {
  await page.goto("/events/city-sessions");
  await page
    .getByRole("button", { name: /Front lawn, row A, seat 1,/ })
    .click();
  await page.getByRole("button", { name: "Reserve seats" }).click();
  await expect(page).toHaveURL(/\/checkout\//);
  await page.getByRole("button", { name: "Cancel reservation" }).click();
  await expect(page).toHaveURL(/\/events\/city-sessions\?cancelled=true/);
  await expect(
    page.getByRole("button", { name: /Front lawn, row A, seat 1,/ }),
  ).toBeEnabled();
});

test("mobile navigation and layouts remain usable", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Explore AFTER HOURS" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("home-mobile.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .locator("#mobile-navigation")
    .getByRole("link", { name: "Discover" })
    .click();
  await expect(page).toHaveURL(/\/events$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("organizer creates and edits an event and configures a venue", async ({
  page,
}, testInfo) => {
  test.skip(
    !process.env.E2E_ORGANIZER_EMAIL || !process.env.E2E_ORGANIZER_PASSWORD,
    "Requires a confirmed Supabase account with an ORGANIZER or ADMIN profile.",
  );
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/organizer/dashboard");
  await page.getByRole("link", { name: "Open organizer sign in" }).click();
  await page.getByLabel("Email address").fill(process.env.E2E_ORGANIZER_EMAIL!);
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.E2E_ORGANIZER_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "SET THE STAGE." }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("organizer-desktop.png"),
    fullPage: true,
  });
  await page.getByRole("link", { name: "Create event", exact: true }).click();
  await page.getByLabel("Event title", { exact: true }).fill("THE TEST ENCORE");
  await page
    .getByLabel("Subtitle", { exact: true })
    .fill("A night to remember");
  await page
    .getByLabel("Description", { exact: true })
    .fill(
      "A live event created through the organizer interface to verify the complete editor.",
    );
  const future = new Date(Date.now() + 45 * 86400000)
    .toISOString()
    .slice(0, 10);
  await page
    .getByLabel("Date & time (Philippine Standard Time)")
    .fill(`${future}T19:00`);
  await page.getByLabel("Floor (PHP)", { exact: true }).fill("3210.50");
  await page.getByLabel("Visibility").selectOption("PUBLISHED");
  await page.getByRole("button", { name: "Create event", exact: true }).click();
  await expect(page).toHaveURL(/\/organizer\/events$/);
  const row = page.locator("article").filter({
    has: page.getByRole("heading", { name: "THE TEST ENCORE", exact: true }),
  });
  await expect(row).toBeVisible();
  await row.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page.getByLabel("Floor (PHP)", { exact: true })).toHaveValue(
    "3210.50",
  );
  await page
    .getByLabel("Event title", { exact: true })
    .fill("THE TEST ENCORE EDITED");
  await page.getByRole("button", { name: "Save event", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "THE TEST ENCORE EDITED" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Venues & seats", exact: true }).click();
  await page.getByRole("button", { name: "Add venue", exact: true }).click();
  await page.getByLabel("Venue name").fill("The Test Room");
  await page.getByLabel("City", { exact: true }).fill("Taguig");
  await page
    .getByLabel("Address", { exact: true })
    .fill("123 Test Avenue, Taguig");
  await page
    .getByLabel("Description", { exact: true })
    .fill("An intimate space for live performances.");
  await page.getByLabel("Seats per row").fill("6");
  await page.getByRole("button", { name: "Save venue", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "The Test Room" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("expired hold is clearly blocked in checkout", async ({ page }) => {
  await page.goto("/events/after-hours");
  await page.getByRole("button", { name: /Floor, row A, seat 1,/ }).click();
  await page
    .getByText("Development simulation controls", { exact: true })
    .click();
  await page
    .getByLabel("Scenario", { exact: true })
    .selectOption("RESERVATION_EXPIRED");
  await page
    .getByRole("button", { name: "Arm next request", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Reserve seats", exact: true })
    .click();
  await expect(page).toHaveURL(/\/checkout\//);
  await expect(
    page.getByText("Your reservation has expired.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirm booking", exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole("timer")).toHaveText("00:00");
});
