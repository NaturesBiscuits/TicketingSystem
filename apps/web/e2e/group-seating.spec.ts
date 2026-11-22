import { test, expect, type Page } from "@playwright/test";

// Two fans in two tabs (demo mode shares its data between tabs). Fan 2 wants
// two seats; fan 1 holds one of them first. Fan 2 must be asked how to keep
// the pair together before anything is held, never left with one ticket.
const seat = (page: Page, row: string, n: number) =>
  page.getByRole("button", {
    name: new RegExp(`^Floor, row ${row}, seat ${n},`),
  });

/** A floor row with four free seats in a row (10 seats per floor row). */
async function freeRun(page: Page): Promise<[string, number]> {
  for (const row of ["C", "D", "B", "A"])
    for (let n = 1; n <= 7; n++) {
      const run = [0, 1, 2, 3].map((i) => seat(page, row, n + i));
      const free = await Promise.all(run.map((s) => s.isEnabled()));
      if (free.every(Boolean)) return [row, n];
    }
  throw new Error("No four free seats in a row on the floor.");
}

test("a fan who loses part of their group is asked before holding fewer seats", async ({
  context,
}) => {
  const one = await context.newPage();
  const two = await context.newPage();
  for (const page of [one, two]) {
    await page.goto("/events/after-hours");
    await expect(page.locator(".seat-map button.seat").first()).toBeVisible();
  }
  const [row, n] = await freeRun(one);
  await seat(one, row, n).click();
  await seat(one, row, n + 1).click();
  await seat(two, row, n).click();
  await seat(two, row, n + 2).click();

  await one.getByRole("button", { name: "Reserve seats" }).click();
  await expect(one).toHaveURL(/\/checkout\//);

  // Fan 2's map updates live and says what happened.
  await expect(
    two.getByRole("status").filter({ hasText: "just taken" }),
  ).toContainText(
    `Row ${row} · Seat ${n} was just taken by another fan. You still have 1 of your 2 seats.`,
  );
  await two.getByRole("button", { name: "Reserve seats" }).click();
  const dialog = two.getByRole("dialog", { name: "KEEP YOUR GROUP TOGETHER." });
  await expect(dialog).toBeVisible();
  const keep = dialog.getByRole("radio", {
    name: /Keep your seat and sit together/,
  });
  await expect(keep).toBeChecked();
  await expect(keep.locator("xpath=ancestor::label")).toContainText(
    `Row ${row} · Seats ${n + 2}–${n + 3}`,
  );
  await dialog.getByRole("button", { name: "Hold 2 seats" }).click();
  await expect(two).toHaveURL(/\/checkout\//);
  await expect(two.getByText(`Row ${row} · Seat ${n + 2}`)).toBeVisible();
  await expect(two.getByText(`Row ${row} · Seat ${n + 3}`)).toBeVisible();
});

test("finds seats together for a group of six", async ({ page }) => {
  await page.goto("/events/after-hours");
  await expect(page.locator(".seat-map button.seat").first()).toBeVisible();
  for (let i = 0; i < 4; i++)
    await page.getByRole("button", { name: "More people" }).click();
  await page.getByRole("button", { name: "Find seats" }).click();
  await expect(page.locator(".group-finder-result")).toContainText(
    "6 seats side by side",
  );
  await expect(page.locator(".seat-map [aria-pressed=true]")).toHaveCount(6);
});
