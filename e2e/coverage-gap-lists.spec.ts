import { expect, test } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

// The seed has no signups, so every subteam has days without its lead and every shift is short
// of mentors: long lists, which is what these tests need.

test("a lead opens their subteam's days without the lead, grouped by week, and follows a week to Coverage", async ({ page }) => {
  await signInAs(page, "member-lead");
  await page.goto("/coverage");
  const box = page.getByTestId("no-lead-days");
  await box.locator(":scope > summary").click();
  const row = box.getByTestId("no-lead-subteam").first();
  const subteam = await row.getAttribute("data-subteam");
  // One collapsed row per subteam: a count and the next day, no wall of dates.
  await expect(row.locator(":scope > details > summary")).toHaveText(/^.+: \d+ days?, next [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/);
  await row.locator(":scope > details > summary").click();

  const weeks = row.getByTestId("no-lead-week");
  await expect(weeks.first()).toBeVisible();
  const first = weeks.first();
  const monday = await first.getAttribute("data-week");
  await expect(first.getByTestId("gap-week-link")).toContainText(/^Week of [A-Z][a-z]{2} \d{1,2}/);
  await expect(first.getByTestId("gap-week-link")).toContainText(/\d+ days?$/);
  // Days are short, without the year: "Mon 11, Tue 12".
  await expect(first.locator("p")).toHaveText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2}(, (Mon|Tue|Wed|Thu|Fri|Sat|Sun) ([A-Z][a-z]{2} )?\d{1,2})*$/);
  await expect(row).not.toContainText("2027");

  await first.getByTestId("gap-week-link").click();
  await expect(page).toHaveURL(new RegExp(`/coverage\\?week=${monday}&subteam=${subteam}$`));
  const label = new Date(`${monday}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
  await expect(page.getByTestId("week-label")).toContainText(label);
});

test("Mentor gaps are grouped by week: the next weeks first, Show all for the rest", async ({ page }) => {
  await signInAs(page, "mentor");
  await page.goto("/coverage");
  const box = page.getByTestId("mentor-gaps");
  await box.locator(":scope > summary").click();
  const total = Number(await box.getByTestId("mentor-gap-count").textContent());
  expect(total).toBeGreaterThan(20);

  const weeks = box.getByTestId("mentor-gap-week");
  const visible = weeks.locator("visible=true");
  await expect(visible).toHaveCount(4);
  await expect(weeks.first().getByTestId("gap-week-link")).toHaveAttribute("href", /^\/coverage\?week=\d{4}-\d{2}-\d{2}&needs=mentors$/);

  const showAll = box.getByTestId("gap-show-all");
  await expect(showAll.locator("summary")).toContainText(/Show all \(\d+ more weeks?\)/);
  await showAll.locator("summary").click();
  const all = await weeks.count();
  expect(all).toBeGreaterThan(4);
  await expect(visible).toHaveCount(all);
  // Every short shift is in exactly one week.
  await expect(box.locator('[data-testid="mentor-gap-week"] a[href^="/coverage/shift/"]')).toHaveCount(total);
});

test("filtered to a subteam, Member gaps and Days without the lead show only that subteam", async ({ page }) => {
  const fab = await withDb(async (db) => (await db.query(`select id from "Subteam" where name = 'Fabrication' and "archivedAt" is null`)).rows[0].id as string);
  await signInAs(page, "planner");
  await page.goto(`/coverage?subteam=${fab}`);
  await expect(page.getByTestId("member-gap-subteam")).toHaveCount(1);
  await expect(page.getByTestId("member-gap-subteam")).toHaveAttribute("data-subteam", "Fabrication");
  await expect(page.getByTestId("no-lead-subteam")).toHaveCount(1);
  await expect(page.getByTestId("no-lead-subteam")).toHaveAttribute("data-subteam", fab);

  await page.goto("/coverage");
  expect(await page.getByTestId("member-gap-subteam").count()).toBeGreaterThan(1);
});
