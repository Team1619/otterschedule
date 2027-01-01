import { expect, test } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

// Home. The tests run before the season (its first week is Jan 4, 2027), so "this week" is
// the season summary; the week strip and the season line are unit-tested in
// src/lib/home-extra.test.ts.

async function quickPerson(page: import("@playwright/test").Page, quick: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  return page.locator("form", { has: page.getByTestId(`quick-${quick}`) }).locator('input[name="personId"]').inputValue();
}

async function signUp(personId: string, date: string, code: string, status = "PLANNED") {
  await withDb(async (db) => {
    const { rows: [m] } = await db.query(`select "subteamId" as id from "SubteamMembership" where "personId" = $1 and "isPrimary"`, [personId]);
    await db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", status, "updatedAt")
       select gen_random_uuid()::text, $1, s.id, $2, $1, $5, now() from "Shift" s where s."localDate" = $3 and s.code = $4`,
      [personId, m.id, date, code, status],
    );
  });
}

test("a member with no signups is told so, with the deadline, Sign up, Repeat weekly and the parent calendar link", async ({ page }) => {
  const id = await quickPerson(page, "member");
  await clearSignups([id]);
  await signInAs(page, "member");
  await expect(page.getByTestId("season-line")).toContainText(/Signup deadline Fri, Apr 30|Week \d+ of \d+/);
  await expect(page.getByTestId("home-not-signed-up")).toContainText("You haven't signed up for the season yet");
  await expect(page.getByTestId("home-not-signed-up")).toContainText("Signup deadline: Fri, Apr 30.");
  await expect(page.getByRole("link", { name: "Repeat weekly" })).toHaveAttribute("href", "/my-shifts/repeat");
  // Members without a lead role have nothing to attend to beyond their own shifts.
  await expect(page.getByText("Needs attention")).toHaveCount(0);
  await page.getByTestId("home-sign-up").click();
  await expect(page).toHaveURL(/\/my-shifts/);
  await page.goto("/");
  await page.getByTestId("my-calendar-link").click();
  await expect(page).toHaveURL(/\/my-shifts\/calendar-link/);
});

test("the next shift leads Home, dropped shifts left out; the season summary names short weeks", async ({ page }) => {
  const id = await quickPerson(page, "member");
  await clearSignups([id]);
  const subteam = await withDb(async (db) => {
    const { rows } = await db.query(
      `select s.name from "SubteamMembership" m join "Subteam" s on s.id = m."subteamId" where m."personId" = $1 and m."isPrimary"`,
      [id],
    );
    return rows[0].name as string;
  });
  await signUp(id, "2027-01-09", "M", "DROPPED"); // left out
  await signUp(id, "2027-01-10", "A");
  try {
    await signInAs(page, "member");
    const card = page.getByTestId("home-next-shift");
    await expect(card.getByTestId("home-next-day")).toHaveText("Sun, Jan 10");
    await expect(card).toContainText("12:00 pm–5:00 pm");
    await expect(card).toContainText(subteam);
    await expect(card.getByTestId("home-next-count")).toHaveText(`1 ${subteam} member signed up, you included`);
    // The mentor flag is not for members without a lead role.
    await expect(card.getByTestId("home-next-seats")).toHaveCount(0);
    await expect(card.getByRole("link", { name: "Change or drop" })).toHaveAttribute("href", "/my-shifts?week=2027-01-04");
    await expect(page.getByTestId("home-season")).toContainText("You're signed up for 1 shift this season.");
    await expect(page.getByTestId("home-season-weeks")).toContainText("short of your weekly minimum, starting with the week of Jan 4");
  } finally {
    await clearSignups([id]);
  }
});

test("mentors see the next shift's mentor seats; planners see what needs them", async ({ page }) => {
  const mentor = await quickPerson(page, "mentor");
  await clearSignups([mentor]);
  await signUp(mentor, "2027-01-09", "E");
  try {
    await signInAs(page, "mentor");
    await expect(page.getByTestId("home-next-seats")).toBeVisible();
    await expect(page.getByTestId("home-next-count")).toContainText("mentor signed up, you included");

    await signInAs(page, "planner");
    const attention = page.getByTestId("home-attention");
    // The fake season has shifts with too few mentors: the soonest are named with their seats.
    await expect(attention.locator('[data-testid^="attention-short-"]').first()).toBeVisible();
    await expect(attention.getByTestId("attention-seats").first()).toBeVisible();
    await attention.locator('[data-testid^="attention-short-"]').first().click();
    await expect(page).toHaveURL(/\/coverage\/shift\//);
  } finally {
    await clearSignups([mentor]);
  }
});

test("a lead sees who on their subteam has not signed up", async ({ page }) => {
  await signInAs(page, "member-lead");
  const item = page.getByTestId("home-attention").locator('[data-testid^="attention-missing-"]');
  await expect(item).toContainText(/\d+ on .+ (hasn't|haven't) signed up/);
  await item.click();
  await expect(page).toHaveURL(/\/subteam\?subteam=/);
});

test("a meal coordinator sees the next meals with headcounts, and no shifts of their own", async ({ page }) => {
  await signInAs(page, "meal-coordinator");
  await expect(page.getByTestId("home-meals").locator("li").first()).toContainText(/Lunch|Dinner/);
  await expect(page.getByTestId("home-next-shift")).toHaveCount(0);
  await expect(page.getByTestId("home-not-signed-up")).toHaveCount(0);
  await page.getByRole("link", { name: "All meals" }).click();
  await expect(page).toHaveURL(/\/meals$/);
});

test("someone with a role request waiting sees it on Home", async ({ page }) => {
  const id = await quickPerson(page, "member");
  try {
    await withDb((db) => db.query(`update "Person" set "requestedKind" = 'MENTOR' where id = $1`, [id]));
    await signInAsId(page, id);
    await expect(page.getByTestId("attention-my-kind")).toHaveText(/Your request to be a mentor is with the planners/);
  } finally {
    await withDb((db) => db.query(`update "Person" set "requestedKind" = null where id = $1`, [id]));
  }
});
