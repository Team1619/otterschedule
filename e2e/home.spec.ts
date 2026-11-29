import { expect, test } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

// Home. The tests run before the season, so "today" has no shifts in the
// next 7 days; the 7-day list itself is unit-tested in src/lib/home.test.ts.

async function quickPerson(page: import("@playwright/test").Page, quick: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  return page.locator("form", { has: page.getByTestId(`quick-${quick}`) }).locator('input[name="personId"]').inputValue();
}

test("a member with no signups is told so, with the deadline, a Sign up button and the parent calendar link", async ({ page }) => {
  const id = await quickPerson(page, "member");
  await clearSignups([id]);
  await signInAs(page, "member");
  await expect(page.getByTestId("role-line")).toHaveText("Member");
  await expect(page.getByTestId("subteams")).not.toContainText(/Primary|Secondary|Lead/);
  await expect(page.getByTestId("home-not-signed-up")).toContainText("You haven't signed up for the season yet.");
  await expect(page.getByTestId("home-not-signed-up")).toContainText("Signup deadline: Thu, Dec 31.");
  await page.getByTestId("home-sign-up").click();
  await expect(page).toHaveURL(/\/my-shifts/);
  await page.goto("/");
  await page.getByTestId("parent-calendar-link").click();
  await expect(page).toHaveURL(/\/my-shifts\/calendar-link/);
});

test("nothing in the next 7 days shows the next shift; dropped shifts are left out", async ({ page }) => {
  const id = await quickPerson(page, "member");
  await clearSignups([id]);
  const subteam = await withDb(async (db) => {
    const { rows: [m] } = await db.query(
      `select m."subteamId" as id, s.name from "SubteamMembership" m join "Subteam" s on s.id = m."subteamId" where m."personId" = $1 and m."isPrimary"`,
      [id],
    );
    const add = (date: string, code: string, status: string) =>
      db.query(
        `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", status, "updatedAt")
         select gen_random_uuid()::text, $1, s.id, $2, $1, $5, now() from "Shift" s where s."localDate" = $3 and s.code = $4`,
        [id, m.id, date, code, status],
      );
    await add("2027-01-09", "M", "DROPPED"); // left out
    await add("2027-01-10", "A", "PLANNED");
    return m as { id: string; name: string };
  });
  try {
    await signInAs(page, "member");
    await expect(page.getByTestId("home-nothing-this-week")).toContainText("Nothing in the next 7 days.");
    await expect(page.getByTestId("home-next")).toHaveText(`Next: Sun, Jan 10, 12:00 pm, ${subteam.name}`);
    await expect(page.getByTestId("home-sign-up")).toBeVisible();
  } finally {
    await clearSignups([id]);
  }
});

test("role lines name lead roles; everyone gets the same Home, with no tab buttons or volunteer message", async ({ page }) => {
  await signInAs(page, "member-lead");
  await expect(page.getByTestId("role-line")).toHaveText(/^Member · .+ Lead$/);
  await signInAs(page, "planner");
  await expect(page.getByTestId("role-line")).toContainText("Mentor");
  await expect(page.getByTestId("role-line")).toContainText("Planner");
  await expect(page.getByTestId("parent-calendar-link")).toHaveCount(0); // members only
  expect((await page.goto("/my-shifts/calendar-link"))?.status()).toBe(404);
  await page.goto("/");
  await expect(page.locator("main").getByRole("link", { name: "Planner" })).toHaveCount(0);
  await signInAs(page, "meal-coordinator");
  await expect(page.getByTestId("role-line")).toHaveText("Volunteer · Meal coordinator");
  await expect(page.locator("main")).not.toContainText("Volunteers don't sign up");
  await expect(page.getByTestId("next-7-days")).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: "Meals" })).toHaveCount(0);

  // A lead mentor's line names the subteam.
  const leadMentor = await withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id, s.name from "Person" p join "SubteamMembership" m on m."personId" = p.id join "Subteam" s on s.id = m."subteamId"
       where m.role = 'LEAD_MENTOR' and not p."isPlanner" order by p."displayName" limit 1`,
    );
    return rows[0] as { id: string; name: string };
  });
  await signInAsId(page, leadMentor.id);
  await expect(page.getByTestId("role-line")).toContainText(`${leadMentor.name} Lead Mentor`);
});
