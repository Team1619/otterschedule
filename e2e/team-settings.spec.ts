import { expect, test } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

// Planner -> Team: the saved team replaces the environment's defaults everywhere it is named.
// The test removes the saved row afterwards, so the rest of the suite sees the defaults.
const TOKEN = "e2eteamfeed" + "0".repeat(32); // 43 characters, like a real token

test.afterEach(async () => {
  await withDb(async (db) => {
    await db.query(`delete from "TeamSettings"`);
    await db.query(`update "Person" set "calendarToken" = null where "calendarToken" = $1`, [TOKEN]);
  });
});

test("a planner renames the team; titles, sign-in page and calendar feed follow", async ({ page, browser }) => {
  await signInAs(page, "planner");
  await page.goto("/planner/team");
  await expect(page.getByTestId("team-label")).toHaveText("Team 1619"); // from TEAM_NUMBER in the dev stack
  await expect(page).toHaveTitle("Team 1619 · OtterSchedule");

  const form = page.getByTestId("team-form");
  await form.locator('input[name="teamNumber"]').fill("");
  await form.locator('input[name="teamName"]').fill("Riverside Robotics Club");
  await form.locator('input[name="brandColor"]').fill("#336699");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("status")).toHaveText("Team settings saved.");
  await expect(page.getByTestId("team-label")).toHaveText("Riverside Robotics Club");
  await expect(page).toHaveTitle("Riverside Robotics Club · OtterSchedule");

  const stored = await withDb((db) => db.query(`select "teamNumber", "teamName", "brandColor" from "TeamSettings"`));
  expect(stored.rows).toEqual([{ teamNumber: null, teamName: "Riverside Robotics Club", brandColor: "#336699" }]);

  // A planner's calendar link uses the team's name in the feed's title.
  await withDb((db) =>
    db.query(`update "Person" set "calendarToken" = $1 where id = (select id from "Person" where "isPlanner" order by "displayName" limit 1)`, [
      TOKEN,
    ]),
  );
  const feed = await page.request.get(`/cal/${TOKEN}.ics`);
  expect(await feed.text()).toContain("X-WR-CALNAME:Riverside Robotics Club shifts");

  const visitor = await browser.newPage();
  await visitor.goto("/login");
  await expect(visitor.getByTestId("login-team")).toHaveText("Riverside Robotics Club");
  await expect(visitor.getByText("Sign in with your team1619.test Google account.")).toBeVisible();
  await visitor.close();
});

test("the team form refuses a bad number or a blank name", async ({ page }) => {
  await signInAs(page, "planner");
  await page.goto("/planner/team");
  const form = page.getByTestId("team-form");
  await form.locator('input[name="teamNumber"]').evaluate((el: HTMLInputElement) => el.removeAttribute("pattern"));
  await form.locator('input[name="teamNumber"]').fill("16.5");
  await form.locator('input[name="teamName"]').evaluate((el: HTMLInputElement) => el.removeAttribute("required"));
  await form.locator('input[name="teamName"]').fill(" ");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toContainText("Team number: a whole number, or blank.");
  await expect(form.getByRole("alert")).toContainText("Team name: required.");
  expect((await withDb((db) => db.query(`select count(*)::int as n from "TeamSettings"`))).rows[0].n).toBe(0);
});
