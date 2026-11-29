import { expect, test, type Page } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

test.describe.configure({ timeout: 90_000 });

// Week of Mon Feb 1 – Sun Feb 7, 2027: a normal week (Mon, Tue, Thu, Fri evenings; Sat M A E; Sun A E).
const WEEK = "2027-02-01";

async function quickPersonId(page: Page, quick: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  return page.locator("form", { has: page.getByTestId(`quick-${quick}`) }).locator('input[name="personId"]').inputValue();
}

async function clearWeek(personId: string) {
  await withDb((db) =>
    db.query(
      `delete from "Signup" where "personId" = $1 and "shiftId" in
         (select id from "Shift" where "localDate" between '2027-02-01' and '2027-02-07')`,
      [personId],
    ),
  );
}

const day = (page: Page, date: string) => page.locator(`[data-date="${date}"]`);
const shift = (page: Page, date: string, nth = 0) => day(page, date).getByTestId("shift").nth(nth);

test("a member fills a week, sees the weekly count and warnings, drops with a reason and signs up again", async ({ page }) => {
  const id = await quickPersonId(page, "member");
  await clearWeek(id);
  try {
    await signInAs(page, "member");
    await page.goto(`/my-shifts?week=${WEEK}`);
    await expect(page.getByTestId("week-summary")).toContainText("0 shifts this week");
    await expect(page.getByTestId("week-warning")).toHaveCount(2); // below minimum, no Tue/Thu

    await shift(page, "2027-02-02").getByTestId("sign-up").getByRole("button").click(); // Tue evening
    await expect(shift(page, "2027-02-02")).toHaveAttribute("data-state", "signed-up");
    await shift(page, "2027-02-06", 0).getByTestId("sign-up").getByRole("button").click(); // Sat M
    await expect(shift(page, "2027-02-06", 0)).toHaveAttribute("data-state", "signed-up");
    await expect(page.getByTestId("week-warning")).toHaveText(["2 of the 3 shifts a week needed."]);
    await shift(page, "2027-02-07", 0).getByTestId("sign-up").getByRole("button").click(); // Sun A
    await expect(page.getByTestId("week-summary")).toContainText("3 shifts this week");
    await expect(page.getByTestId("week-warning")).toHaveCount(0);

    // Through the signup deadline a drop is one tap: no reason.
    const sat = shift(page, "2027-02-06", 0);
    await expect(sat.getByTestId("drop")).not.toContainText(/reason|replacement/i);
    await sat.getByTestId("drop").getByRole("button", { name: "Drop" }).click();
    await expect(sat).toHaveAttribute("data-state", "open");
    await expect(sat).toContainText("Dropped");
    await expect(sat).not.toContainText("Dropped (");
    await expect(page.getByTestId("week-summary")).toContainText("2 shifts this week");

    // The row is kept as history and comes back on a re-signup.
    await sat.getByTestId("sign-up").getByRole("button", { name: "Sign up again" }).click();
    await expect(sat).toHaveAttribute("data-state", "signed-up");
    const rows = await withDb(async (db) => {
      const { rows } = await db.query(
        `select s.status, (select count(*) from "AuditLog" a where a."entityId" = s.id)::int as audits
         from "Signup" s join "Shift" sh on sh.id = s."shiftId"
         where s."personId" = $1 and sh."localDate" = '2027-02-06' and sh.code = 'M'`,
        [id],
      );
      return rows;
    });
    expect(rows).toEqual([{ status: "PLANNED", audits: 3 }]); // signup, drop, re-signup

    // Running late keeps the signup.
    const tue = shift(page, "2027-02-02");
    await tue.getByTestId("more").locator("summary").click();
    await tue.getByTestId("late").getByRole("button").click();
    await expect(tue).toContainText("Running late");
    await expect(tue).toHaveAttribute("data-state", "signed-up");
  } finally {
    await clearWeek(id);
  }
});

test("a lead's week shows only shifts: leads meetings are not in the app", async ({ page }) => {
  await signInAs(page, "member-lead");
  await page.goto(`/my-shifts?week=${WEEK}`);
  const tue = day(page, "2027-02-02");
  await expect(tue.getByTestId("shift")).toHaveCount(1);
  await expect(tue).not.toContainText("Leads");
});

test("a planner's edit that breaks a rule shows a warning naming it, and saves only on 'Save anyway'", async ({ page }) => {
  const id = await quickPersonId(page, "member");
  await clearWeek(id);
  try {
    // The member has a compliant week.
    await signInAs(page, "member");
    await page.goto(`/my-shifts?week=${WEEK}`);
    for (const [date, nth] of [["2027-02-02", 0], ["2027-02-06", 0], ["2027-02-07", 0]] as const) {
      await shift(page, date, nth).getByTestId("sign-up").getByRole("button").click();
      await expect(shift(page, date, nth)).toHaveAttribute("data-state", "signed-up");
    }

    await signInAs(page, "planner");
    await page.goto(`/planner/people/${id}?week=${WEEK}`);
    const tue = shift(page, "2027-02-02");
    await tue.getByTestId("drop").getByRole("button", { name: "Drop" }).click();

    const dialog = tue.getByRole("alertdialog");
    await expect(dialog).toContainText("2 of the 3 shifts a week needed.");
    await expect(dialog).toContainText("No Tuesday or Thursday shift this week.");
    await expect(tue).toHaveAttribute("data-state", "signed-up"); // nothing saved yet

    await dialog.getByRole("button", { name: "Save anyway" }).click();
    await expect(tue).toHaveAttribute("data-state", "open");

    const audit = await withDb(async (db) => {
      const { rows } = await db.query(
        `select a.action, p."isPlanner" from "AuditLog" a join "Person" p on p.id = a."actorId"
         join "Signup" s on s.id = a."entityId" join "Shift" sh on sh.id = s."shiftId"
         where s."personId" = $1 and sh."localDate" = '2027-02-02'
         order by a."createdAt" desc limit 1`,
        [id],
      );
      return rows[0];
    });
    expect(audit).toEqual({ action: "drop", isPlanner: true });
  } finally {
    await clearWeek(id);
  }
});

test("a planner adds a signup for someone; there is no move", async ({ page }) => {
  const id = await quickPersonId(page, "member");
  await clearWeek(id);
  try {
    await signInAs(page, "planner");
    await page.goto(`/planner/people/${id}?week=${WEEK}`);
    await shift(page, "2027-02-04").getByTestId("sign-up").getByRole("button").click(); // Thu
    // Adding one shift to an empty week breaks nothing new (already below minimum): saved directly.
    await expect(shift(page, "2027-02-04")).toHaveAttribute("data-state", "signed-up");
    await expect(page.getByTestId("move")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(/Move to|\bMove\b/);
  } finally {
    await clearWeek(id);
  }
});

test("a mentor dropping from a short shift is told it leaves fewer than two mentors", async ({ page }) => {
  const id = await quickPersonId(page, "mentor");
  await clearWeek(id);
  try {
    await signInAs(page, "mentor");
    await page.goto(`/my-shifts?week=${WEEK}`);
    const fri = shift(page, "2027-02-05");
    await fri.getByTestId("sign-up").getByRole("button").click();
    await expect(fri).toHaveAttribute("data-state", "signed-up");
    // No standing warning on the shift: the mentor is warned only when dropping.
    await expect(fri.getByTestId("mentor-drop-warning")).toHaveCount(0);
    // A mentor sees two plain numbers: their own subteam's mentors and the whole team's.
    await expect(fri.getByTestId("shift-count")).toHaveText(/^1 .+ mentor · 1 mentor in all$/);
    // Dropping asks first; cancelling keeps the shift.
    await fri.getByTestId("drop").getByRole("button", { name: "Drop" }).click();
    const ask = page.getByRole("dialog");
    await expect(ask).toContainText("Drop anyway?");
    await expect(ask).toContainText("Only 1 mentor is signed up. Dropping leaves this shift with fewer than 2 mentors.");
    await ask.getByRole("button", { name: "Cancel" }).click();
    await expect(ask).toBeHidden();
    await expect(fri).toHaveAttribute("data-state", "signed-up");
  } finally {
    await clearWeek(id);
  }
});

test("replacement requests are gone", async ({ page }) => {
  await signInAs(page, "member");
  expect((await page.request.get("/my-shifts/replacements")).status()).toBe(404);
  await page.goto(`/my-shifts?week=${WEEK}`);
  await expect(page.locator("main")).not.toContainText(/replacement/i);
});
