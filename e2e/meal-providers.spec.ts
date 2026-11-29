import { expect, test } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

// Meals: who is providing each meal, typed by the meal coordinator. Free text, never a person.
test.afterEach(async () => {
  await withDb((db) => db.query(`delete from "MealProvider"`));
});

test("a meal coordinator records who provides a meal, changes it and clears it", async ({ page }) => {
  await signInAs(page, "meal-coordinator");
  await page.goto("/meals?week=2027-02-01");
  const lunch = page.locator('[data-testid="meal-row"][data-date="2027-02-06"][data-meal="LUNCH"]');
  await lunch.getByLabel("Provided by").fill("  Example   family ");
  await lunch.getByRole("button", { name: "Save" }).click();
  await expect(lunch.getByRole("status")).toHaveText("Saved.");

  await page.reload();
  await expect(lunch.getByLabel("Provided by")).toHaveValue("Example family");
  const row = (await withDb((db) => db.query(`select "provider", to_char("date", 'YYYY-MM-DD') as date, "meal" from "MealProvider"`))).rows;
  expect(row).toEqual([{ provider: "Example family", date: "2027-02-06", meal: "LUNCH" }]);

  await lunch.getByLabel("Provided by").fill("");
  await lunch.getByRole("button", { name: "Save" }).click();
  await expect(lunch.getByRole("status")).toHaveText("Cleared.");
  expect((await withDb((db) => db.query(`select count(*)::int as n from "MealProvider"`))).rows[0].n).toBe(0);
});

test("a planner can set it too; it is refused for a day with no such meal", async ({ page }) => {
  await signInAs(page, "planner");
  await page.goto("/meals?week=2027-02-01");
  const dinner = page.locator('[data-testid="meal-row"][data-date="2027-02-06"][data-meal="DINNER"]');
  await dinner.getByLabel("Provided by").fill("Pizza night");
  await dinner.getByRole("button", { name: "Save" }).click();
  await expect(dinner.getByRole("status")).toHaveText("Saved.");

  // Tuesday evenings serve no dinner: a form changed to that day is refused.
  await dinner.locator('input[name="date"]').evaluate((el: HTMLInputElement) => (el.value = "2027-02-02"));
  await dinner.getByRole("button", { name: "Save" }).click();
  await expect(dinner.getByRole("alert")).toHaveText("No shift serves that meal on that day.");
});

test("members and mentors never see the Meals page or its providers", async ({ page }) => {
  await withDb(async (db) => {
    const season = await db.query(`select id from "Season" where "isActive"`);
    await db.query(
      `insert into "MealProvider" (id, "seasonId", date, meal, provider, "updatedAt") values ('e2e-meal', $1, '2027-02-06', 'LUNCH', 'Example family', now())`,
      [season.rows[0].id],
    );
  });
  for (const who of ["member", "mentor"]) {
    await signInAs(page, who);
    expect((await page.goto("/meals"))?.status(), who).toBe(404);
    for (const path of ["/", "/my-shifts?week=2027-02-01", "/calendar?view=week&date=2027-02-01", "/coverage?week=2027-02-01"]) {
      expect(await (await page.request.get(path)).text(), `${who} ${path}`).not.toContain("Example family");
    }
  }
});
