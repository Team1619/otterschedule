import { expect, test } from "@playwright/test";
import { signInAs } from "./helpers";

const PLANNER_PAGES = ["/planner", "/planner/season", "/planner/templates", "/planner/special-dates"];

test("members, member leads and ordinary mentors cannot open any planner page", async ({ page }) => {
  test.setTimeout(120_000); // 15 page loads; the dev server compiles each page on first visit
  for (const who of ["member", "member-lead", "mentor"]) {
    await signInAs(page, who);
    for (const path of PLANNER_PAGES) {
      expect((await page.goto(path))?.status(), `${who} ${path}`).toBe(404);
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
      await expect(page.getByRole("heading", { name: /Planner|Season settings|Shift templates|Special dates|^Team$/ })).toHaveCount(0);
    }
    await page.goto("/");
    await page.getByRole("button", { name: /^Account: / }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
  }
});

test("planner sees the seeded 2026–27 calendar", async ({ page }) => {
  await signInAs(page, "planner");
  await page.goto("/planner/templates");
  const templates = page.getByTestId("template-list");
  for (const name of ["Weekday evening", "Saturday morning", "Saturday afternoon", "Saturday evening", "Sunday afternoon", "Sunday evening"]) {
    await expect(templates).toContainText(name);
  }
  await expect(templates).toContainText("Mon, Tue, Thu, Fri · 6:00 pm–9:00 pm · E");

  // Leads meetings are not in the app: no screen, no templates.
  expect((await page.goto("/planner/leads-meetings"))?.status()).toBe(404);
  await page.goto("/planner/templates");
  await expect(page.getByTestId("template-list")).not.toContainText("Leads");

  await page.goto("/planner/special-dates");
  const dates = page.getByTestId("special-dates");
  await expect(dates).toContainText("Wed, Mar 17, 2027");
  await expect(dates).toContainText("Full day · Spring break · no meals");
  await expect(dates).toContainText("Sun, May 2, 2027");
  await expect(dates.locator("li", { hasText: "Mon, Apr 26, 2027" })).toContainText("Full day");
  await expect(dates.locator("li", { hasText: "Mon, May 3, 2027" })).toHaveText(/^Mon, May 3, 2027\s*No meeting\s*Remove$/);
});

test("planner edits season settings, with validation", async ({ page }) => {
  await signInAs(page, "planner");
  await page.goto("/planner/season");
  const form = page.getByTestId("season-form");
  await expect(form.locator('input[name="endDate"]')).toHaveValue("2027-05-04");
  await expect(form.locator('input[name="signupDeadline"]')).toHaveValue("2026-12-31");

  await form.locator('input[name="maxShiftsPerWeek"]').fill("2");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toContainText("Member maximum must be at least");

  await form.locator('input[name="maxShiftsPerWeek"]').fill("8");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("status")).toContainText("saved");
  await page.reload();
  await expect(page.getByTestId("season-form").locator('input[name="maxShiftsPerWeek"]')).toHaveValue("8");

  // Put it back.
  await page.getByTestId("season-form").locator('input[name="maxShiftsPerWeek"]').fill("7");
  await page.getByTestId("season-form").getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("season-form").getByRole("status")).toContainText("saved");
});

test("planner adds and deletes a shift template", async ({ page }) => {
  await signInAs(page, "planner");
  await page.goto("/planner/templates");
  const add = page.getByTestId("add-template");
  await add.locator('input[name="name"]').fill("E2E test shift");
  await add.getByLabel("Wed").check();
  await add.locator('input[name="startTime"]').fill("18:00");
  await add.locator('input[name="endTime"]').fill("17:00");
  await add.getByRole("button", { name: "Add" }).click();
  await expect(add.getByRole("alert")).toContainText("End must be after start");

  await add.locator('input[name="endTime"]').fill("20:00");
  await add.getByRole("button", { name: "Add" }).click();
  const item = page.getByTestId("template-list").locator("li", { hasText: "E2E test shift" });
  await expect(item).toContainText("Wed · 6:00 pm–8:00 pm · E");

  await item.locator("summary").click();
  await item.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("template-list").locator("li", { hasText: "E2E test shift" })).toHaveCount(0);
});

test("planner marks a range of dates, cannot double-mark, and removes them", async ({ page }) => {
  await signInAs(page, "planner");
  await page.goto("/planner/special-dates");
  const add = page.getByTestId("add-special-date");
  await add.locator('input[name="date"]').fill("2027-02-01");
  await add.locator('input[name="endDateRange"]').fill("2027-02-02");
  await add.locator('input[name="label"]').fill("E2E closure");
  await add.getByRole("button", { name: "Add" }).click();
  await expect(add.getByRole("status")).toContainText("Marked 2 dates");

  await add.locator('input[name="date"]').fill("2027-02-02");
  await add.locator('input[name="endDateRange"]').fill("");
  await add.locator('input[name="label"]').fill("E2E clash");
  await add.getByRole("button", { name: "Add" }).click();
  await expect(add.getByRole("alert")).toContainText("Already marked: 2027-02-02");

  const rows = page.getByTestId("special-dates").locator("li", { hasText: "E2E closure" });
  await expect(rows).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    await rows.first().getByRole("button", { name: "Remove" }).click();
    await expect(rows).toHaveCount(1 - i);
  }
});
