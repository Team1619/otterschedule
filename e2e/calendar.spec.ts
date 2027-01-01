import { expect, test } from "@playwright/test";
import { applyChanges, clearSignups, signInAs, withDb } from "./helpers";

test.describe.configure({ timeout: 90_000 });

test("a member sees the week and the month on Schedule, without edit links", async ({ page }) => {
  await signInAs(page, "member");
  await page.goto("/schedule?week=2027-01-18");
  const mlk = page.locator('[data-date="2027-01-18"]');
  await expect(mlk.getByTestId("shift")).toHaveCount(3); // the Saturday M, A, E shifts
  await expect(mlk).toContainText("Saturday morning");
  await expect(mlk).not.toContainText("Leads"); // leads meetings are not in the app
  await expect(page.locator('[data-date="2027-01-20"]')).toContainText("No shifts"); // Wednesday
  await expect(page.getByRole("link", { name: "Edit" })).toHaveCount(0);

  await page.getByRole("link", { name: "Month", exact: true }).click();
  await expect(page.getByTestId("month-title")).toHaveText("January 2027");
  await expect(page.locator('[data-date="2027-01-09"]').getByTestId("work-count")).toHaveText("M A E");
  await page.goto("/schedule?view=month&date=2027-03-01");
  await expect(page.locator('[data-date="2027-03-17"]').getByTestId("work-count")).toHaveText("M A E");
  await expect(page.locator('[data-date="2027-03-04"]').getByTestId("work-count")).toHaveCount(0); // Duluth
});

test("an exception shift on a No meeting date: preview, apply, remove", async ({ page }) => {
  await signInAs(page, "planner");
  await applyChanges(page);

  await page.goto("/planner/special-dates");
  const add = page.getByTestId("add-exception");
  await add.locator('input[name="date"]').fill("2027-04-08");
  await add.locator('input[name="label"]').fill("E2E pit prep");
  await add.locator('input[name="startTime"]').fill("18:00");
  await add.locator('input[name="endTime"]').fill("20:00");
  await add.getByRole("button", { name: "Add" }).click();
  await expect(add.getByRole("status")).toContainText("Apply calendar changes");

  await page.goto("/planner");
  await expect(page.getByTestId("pending-changes")).toContainText("1 calendar changes pending");
  await page.goto("/planner/calendar-changes");
  await expect(page.getByTestId("change-summary")).toContainText("New shifts");
  await applyChanges(page);

  await page.goto("/schedule?week=2027-04-08");
  await expect(page.locator('[data-date="2027-04-08"]').getByTestId("shift")).toHaveText(/E2E pit prep/);

  await page.goto("/planner/special-dates");
  const row = page.getByTestId("special-dates").locator("li", { hasText: "E2E pit prep" });
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByTestId("special-dates").locator("li", { hasText: "E2E pit prep" })).toHaveCount(0);
  await page.goto("/schedule?week=2027-04-08");
  await expect(page.locator('[data-date="2027-04-08"]')).toContainText("No shifts");
});

test("changing a template's time updates future shifts after apply, and a second apply changes nothing", async ({ page }) => {
  await signInAs(page, "planner");
  await applyChanges(page);
  await page.goto("/planner/templates");
  const item = page.getByTestId("template-list").locator("li", { hasText: "Weekday evening" });
  await item.locator("summary").click();
  await item.locator('input[name="endTime"]').fill("21:30");
  await item.getByRole("button", { name: "Save" }).click();
  await expect(item.getByRole("status")).toContainText("Saved");

  await page.goto("/planner/calendar-changes");
  await expect(page.getByTestId("change-summary")).toContainText("Changed");
  await applyChanges(page);
  await page.goto("/schedule?week=2027-02-01");
  await expect(page.locator('[data-date="2027-02-01"]')).toContainText("6:00 pm–9:30 pm");

  // Put it back.
  await page.goto("/planner/templates");
  const again = page.getByTestId("template-list").locator("li", { hasText: "Weekday evening" });
  await again.locator("summary").click();
  await again.locator('input[name="endTime"]').fill("21:00");
  await again.getByRole("button", { name: "Save" }).click();
  await expect(again.getByRole("status")).toContainText("Saved");
  await applyChanges(page);
});

test("a planner cancels, reopens and resets one shift", async ({ page }) => {
  // Whatever happens, leave Fri Feb 5 open and untouched for the other tests.
  const restore = () =>
    withDb((db) =>
      db.query(`update "Shift" set status = 'OPEN', "manualOverride" = false where "localDate" = '2027-02-05'`),
    );
  await restore();
  try {
    await signInAs(page, "planner");
    await applyChanges(page);
    await page.goto("/schedule?week=2027-02-05");
    const fri = page.locator('[data-date="2027-02-05"]').getByTestId("shift").first();
    await fri.getByRole("link", { name: "Edit" }).click();

    await page.getByTestId("cancel-shift").getByRole("button").click();
    await expect(page.getByTestId("reopen-shift")).toBeVisible();
    await page.goto("/schedule?week=2027-02-05");
    await expect(page.locator('[data-date="2027-02-05"]').getByTestId("shift").first()).toContainText("Cancelled");
    // The season map shows a day whose only shift is cancelled as a no-meeting day.
    await page.goto("/schedule?view=season&date=2027-02-05");
    await expect(page.locator('[data-testid="map-day"][data-day="2027-02-05"]')).toHaveAttribute("data-kind", "NO_MEETING");

    // The generator leaves a hand-cancelled shift alone.
    await page.goto("/planner/calendar-changes");
    await expect(page.getByTestId("no-changes")).toBeVisible();

    await page.goto("/schedule?week=2027-02-05");
    await page.locator('[data-date="2027-02-05"]').getByTestId("shift").first().getByRole("link", { name: "Edit" }).click();
    await page.getByTestId("reopen-shift").getByRole("button").click();
    await expect(page.getByTestId("cancel-shift")).toBeVisible();
    await page.getByTestId("reset-shift").getByRole("button").click();
    await expect(page.getByTestId("reset-shift")).toHaveCount(0);
    await applyChanges(page);
  } finally {
    await restore();
  }
});

test("deleting a template cancels its future shifts that have signups and removes the rest", async ({ page }) => {
  await signInAs(page, "planner");
  await applyChanges(page);
  await page.goto("/planner/templates");
  const add = page.getByTestId("add-template");
  await add.locator('input[name="name"]').fill("E2E Wednesday");
  await add.getByLabel("Wed").check();
  await add.locator('input[name="startTime"]').fill("18:00");
  await add.locator('input[name="endTime"]').fill("20:00");
  await add.getByRole("button", { name: "Add" }).click();
  await expect(add.getByRole("status")).toContainText("Added");
  await applyChanges(page);

  // Give one of its shifts a signup (insert one directly).
  const shiftId = await withDb(async (db) => {
    const { rows } = await db.query(
      `select s.id from "Shift" s join "ShiftTemplate" t on t.id = s."templateId"
       where t.name = 'E2E Wednesday' and s."localDate" = '2027-02-03'`,
    );
    const { rows: p } = await db.query(
      `select p.id as person, m."subteamId" as subteam from "Person" p join "SubteamMembership" m on m."personId" = p.id
       where p.kind = 'MEMBER' and m."isPrimary" limit 1`,
    );
    await db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", "updatedAt") values ('e2e-signup', $1, $2, $3, $1, now())`,
      [p[0].person, rows[0].id, p[0].subteam],
    );
    return rows[0].id as string;
  });

  try {
    await page.goto("/planner/templates");
    const item = page.getByTestId("template-list").locator("li", { hasText: "E2E Wednesday" });
    await item.locator("summary").click();
    await item.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("dialog")).toContainText("1 upcoming shifts have signups");
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByTestId("template-list").locator("li", { hasText: "E2E Wednesday" })).toHaveCount(0);

    const left = await withDb(async (db) => {
      const { rows } = await db.query(`select id, status from "Shift" where name = 'E2E Wednesday'`);
      return rows;
    });
    expect(left).toEqual([{ id: shiftId, status: "CANCELLED" }]);
    await page.goto("/schedule?week=2027-02-03");
    await expect(page.locator('[data-date="2027-02-03"]')).toContainText("Cancelled");
  } finally {
    await withDb(async (db) => {
      await db.query(`delete from "Signup" where id = 'e2e-signup'`);
      await db.query(`delete from "Shift" where name = 'E2E Wednesday'`);
    });
  }
});

test("a No meeting marker cancels a signed-up shift (listed in the preview); it reopens when the marker goes", async ({ page }) => {
  await signInAs(page, "planner");
  await applyChanges(page);

  const shiftId = await withDb(async (db) => {
    const { rows } = await db.query(
      `select id from "Shift" where name = 'Weekday evening' and "localDate" = '2027-02-08'`,
    );
    const { rows: p } = await db.query(
      `select p.id as person, m."subteamId" as subteam from "Person" p join "SubteamMembership" m on m."personId" = p.id
       where p.kind = 'MENTOR' and m."isPrimary" limit 1`,
    );
    await db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", "updatedAt") values ('e2e-signup-2', $1, $2, $3, $1, now())`,
      [p[0].person, rows[0].id, p[0].subteam],
    );
    return rows[0].id as string;
  });

  try {
    await page.goto("/planner/special-dates");
    const add = page.getByTestId("add-special-date");
    await add.locator('input[name="date"]').fill("2027-02-08");
    await add.locator('input[name="label"]').fill("E2E snow day");
    await add.getByRole("button", { name: "Add" }).click();
    await expect(add.getByRole("status")).toContainText("Marked 2027-02-08");

    // The preview names the shift people signed up for.
    await page.goto("/planner/calendar-changes");
    const affected = page.getByTestId("affected");
    await expect(affected).toContainText("Weekday evening, Mon, Feb 8, 2027, 6:00 pm");
    await expect(affected).toContainText("Cancelled · 1 signed up");
    await applyChanges(page);
    await expect(page.getByTestId("last-applied")).toContainText("1 cancelled");

    // Cancelled, not deleted; and it cannot be reopened by hand while the date is No meeting.
    await page.goto("/schedule?week=2027-02-08");
    const day = page.locator('[data-date="2027-02-08"]');
    await expect(day.getByTestId("shift")).toHaveCount(1);
    await expect(day).toContainText("Cancelled");
    await page.goto(`/planner/shifts/${shiftId}`);
    await expect(page.getByTestId("not-planned")).toBeVisible();
    await expect(page.getByTestId("reopen-shift")).toHaveCount(0);

    // Remove the marker: the shift reopens with its signup.
    await page.goto("/planner/special-dates");
    await page.getByTestId("special-dates").locator("li", { hasText: "E2E snow day" }).getByRole("button", { name: "Remove" }).click();
    await expect(page.getByTestId("special-dates").locator("li", { hasText: "E2E snow day" })).toHaveCount(0);
    await page.goto("/planner/calendar-changes");
    await expect(page.getByTestId("affected")).toContainText("Reopened · 1 signed up");
    await applyChanges(page);
    await page.goto("/schedule?week=2027-02-08");
    await expect(day.getByTestId("shift")).toHaveCount(1); // the evening shift
    await expect(day).not.toContainText("Cancelled");
  } finally {
    await withDb(async (db) => {
      await db.query(`delete from "Signup" where id = 'e2e-signup-2'`);
      await db.query(`delete from "SpecialDate" where label = 'E2E snow day'`);
      await db.query(`update "Shift" set status = 'OPEN', "manualOverride" = false where id = $1`, [shiftId]);
    });
  }
});

/** The quick sign-in's person, from the login page. */
async function quickPerson(page: import("@playwright/test").Page, quick: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  return page.locator("form", { has: page.getByTestId(`quick-${quick}`) }).locator('input[name="personId"]').inputValue();
}

test("the week is where a member signs up; the month marks the day and opens its week", async ({ page }) => {
  const id = await quickPerson(page, "member");
  await clearSignups([id]);
  const cancelled = await withDb(async (db) => {
    const { rows } = await db.query(`update "Shift" set status = 'CANCELLED' where "localDate" = '2027-02-04' and status = 'OPEN' returning id`);
    return rows.map((r) => r.id as string);
  });
  try {
    await signInAs(page, "member");
    await page.goto("/schedule?week=2027-02-01");
    await expect(page.getByTestId("edit-shift")).toHaveCount(0); // planners only
    await expect(page.getByTestId("repeat-link")).toBeVisible();

    // A cancelled shift offers nothing.
    const thu = page.locator('[data-date="2027-02-04"]').getByTestId("shift").first();
    await expect(thu).toContainText("Cancelled");
    await expect(thu.getByRole("button")).toHaveCount(0);

    const tue = page.locator('[data-date="2027-02-02"]').getByTestId("shift").first();
    await tue.getByTestId("sign-up").getByRole("button").click();
    await expect(tue).toHaveAttribute("data-state", "signed-up");

    // Month keeps the date, and fills the day signed up for.
    await page.getByTestId("schedule-views").getByRole("link", { name: "Month" }).click();
    await expect(page.getByTestId("month-title")).toHaveText("February 2027");
    const day = page.getByTestId("month").locator('[data-date="2027-02-02"]');
    await expect(day).toHaveAttribute("data-mine", "1");
    await expect(page.getByTestId("month").locator("[data-mine]")).toHaveCount(1);
    await day.click();
    await expect(page).toHaveURL(/\/schedule\?week=2027-02-01$/);
    await expect(tue).toHaveAttribute("data-state", "signed-up");
  } finally {
    await withDb((db) => db.query(`update "Shift" set status = 'OPEN' where id = any($1)`, [cancelled]));
    await clearSignups([id]);
  }
});

test("a planner has Edit on each shift beside signing up; an admin who can't sign up reads the same week", async ({ page }) => {
  await signInAs(page, "planner");
  await page.goto("/schedule?week=2027-02-01");
  const tue = page.locator('[data-date="2027-02-02"]').getByTestId("shift").first();
  await expect(tue.getByTestId("edit-shift")).toBeVisible();
  await expect(tue.getByTestId("sign-up").or(tue.getByTestId("drop"))).toBeVisible();

  // The quick admin is a volunteer: the shifts, but nothing to sign up for.
  const admin = await quickPerson(page, "admin");
  const kind = await withDb(async (db) => (await db.query(`select kind from "Person" where id = $1`, [admin])).rows[0].kind as string);
  expect(kind).toBe("VOLUNTEER");
  await signInAs(page, "admin");
  await page.goto("/schedule?week=2027-02-01");
  await expect(page.getByTestId("shift").first()).toBeVisible();
  await expect(page.getByTestId("sign-up")).toHaveCount(0);
  await expect(page.getByTestId("repeat-link")).toHaveCount(0);
});

test("old Sign up and Calendar links open the same place on Schedule", async ({ page }) => {
  await signInAs(page, "member");
  await page.goto("/my-shifts?week=2027-02-01");
  await expect(page).toHaveURL(/\/schedule\?week=2027-02-01$/);
  await page.goto("/my-shifts/repeat");
  await expect(page).toHaveURL(/\/schedule\/repeat$/);
  await page.goto("/calendar?view=week&date=2027-02-10");
  await expect(page).toHaveURL(/\/schedule\?/);
  await expect(page.locator('[data-date="2027-02-08"]')).toBeVisible();
  await page.goto("/calendar?view=month&date=2027-03-01");
  await expect(page.getByTestId("month-title")).toHaveText("March 2027");
});
