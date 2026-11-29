import { expect, test } from "@playwright/test";
import { applyChanges, signInAs, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

// Example season data: competition days read their name, spring break has no meals,
// Apr 26 is a full day, Mon May 3 has no meeting and Tue May 4 ends the season.

test("competition days read 'No shifts – <name>' on the Calendar and on Sign up; other empty days read 'No shifts'", async ({ page }) => {
  await signInAs(page, "member");
  for (const path of ["/calendar?view=week&date=", "/my-shifts?week="]) {
    await page.goto(`${path}2027-03-01`);
    for (const d of ["2027-03-02", "2027-03-04", "2027-03-07"]) {
      await expect(page.locator(`[data-date="${d}"]`).getByTestId("no-shifts"), `${path} ${d}`).toHaveText("No shifts – Lake Superior Regional");
    }
    await page.goto(`${path}2027-03-08`);
    await expect(page.locator('[data-date="2027-03-08"]').getByTestId("no-shifts")).toHaveText("No shifts – Lake Superior Regional");
    await expect(page.locator('[data-date="2027-03-10"]').getByTestId("no-shifts")).toHaveText("No shifts"); // a Wednesday
    await page.goto(`${path}2027-04-05`);
    await expect(page.locator('[data-date="2027-04-09"]').getByTestId("no-shifts")).toHaveText("No shifts – Denver Regional");
    await page.goto(`${path}2027-04-26`);
    await expect(page.locator('[data-date="2027-04-26"]').getByTestId("shift")).toHaveCount(3); // full day
    await expect(page.locator('[data-date="2027-04-30"]').getByTestId("no-shifts")).toHaveText("No shifts – World Championship");
    await expect(page.locator('[data-date="2027-05-02"]').getByTestId("no-shifts")).toHaveText("No shifts – World Championship");
    await page.goto(`${path}2027-05-03`);
    await expect(page.locator('[data-date="2027-05-03"]').getByTestId("no-shifts")).toHaveText("No shifts");
    await expect(page.locator('[data-date="2027-05-04"]').getByTestId("shift")).toHaveCount(1); // the last meeting
  }
});

test("special dates are labelled beside the date on the Calendar and on Sign up", async ({ page }) => {
  await signInAs(page, "member");
  for (const path of ["/calendar?view=week&date=", "/my-shifts?week="]) {
    await page.goto(`${path}2027-01-18`);
    await expect(page.locator('[data-date="2027-01-18"]').getByTestId("day-label"), path).toHaveText("· Martin Luther King Jr. Day");
    await expect(page.locator('[data-date="2027-01-19"]').getByTestId("day-label")).toHaveCount(0); // an ordinary Tuesday
    await page.goto(`${path}2027-03-15`);
    await expect(page.getByTestId("day-label")).toHaveText(Array(5).fill("· Spring break"));
    // An empty competition day says the name once, in its "No shifts" line.
    await page.goto(`${path}2027-03-01`);
    await expect(page.locator('[data-date="2027-03-03"]').getByTestId("day-label")).toHaveCount(0);
  }
});

test("spring break shows no meals; the full days around it keep theirs", async ({ page }) => {
  await signInAs(page, "meal-coordinator");
  await page.goto("/meals?week=2027-03-15");
  for (const d of ["2027-03-15", "2027-03-17", "2027-03-19"]) {
    await expect(page.locator(`[data-testid="meal-row"][data-date="${d}"]`), d).toHaveCount(0);
  }
  await expect(page.locator('[data-testid="meal-row"][data-date="2027-03-20"]')).toHaveCount(2); // Saturday lunch, dinner
  await page.goto("/meals?week=2027-04-26");
  await expect(page.locator('[data-testid="meal-row"][data-date="2027-04-26"]')).toHaveCount(2);
});

test("a planner turns a full day's meals off and on again", async ({ page }) => {
  const mealsOn = (date: string) =>
    withDb(async (db) => {
      const { rows } = await db.query(
        `select count(*)::int as n from "Shift" where "localDate" = $1 and status = 'OPEN' and cardinality(meals) > 0`,
        [date],
      );
      return rows[0].n as number;
    });
  await signInAs(page, "planner");
  try {
    await page.goto("/planner/special-dates");
    const mlk = page.getByTestId("special-dates").locator("li", { hasText: "Martin Luther King Jr. Day" });
    await mlk.getByTestId("meals-switch").getByRole("button", { name: "Meals off" }).click();
    await expect(mlk).toContainText("no meals");
    await applyChanges(page);
    expect(await mealsOn("2027-01-18")).toBe(0);
    await page.goto("/calendar?view=week&date=2027-01-18");
    await expect(page.locator('[data-date="2027-01-18"]')).not.toContainText(/Lunch|Dinner/);
  } finally {
    await page.goto("/planner/special-dates");
    const mlk = page.getByTestId("special-dates").locator("li", { hasText: "Martin Luther King Jr. Day" });
    const on = mlk.getByTestId("meals-switch").getByRole("button", { name: "Meals on" });
    if (await on.count()) {
      await on.click();
      await expect(mlk).toContainText("meals served");
    }
    await applyChanges(page);
  }
  expect(await mealsOn("2027-01-18")).toBe(3);
});
