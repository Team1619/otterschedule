import { expect, test, type Page } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

/** A member without a lead role. */
async function aMember() {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id from "Person" p join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
       where p.kind = 'MEMBER' and m.role = 'NONE' order by p."displayName" limit 1`,
    );
    return rows[0] as { id: string };
  });
}

const shift = (page: Page, date: string, nth = 0) => page.locator(`[data-date="${date}"]`).getByTestId("shift").nth(nth);

test("repeat weekly: preview, holidays listed, apply, and a second run adds nothing", async ({ page }) => {
  const a = await aMember();
  await clearSignups([a.id]);
  try {
    await signInAsId(page, a.id);
    // From any week, the button fills the whole season.
    await page.goto("/my-shifts?week=2027-02-15");
    await expect(page.getByTestId("repeat-link")).toHaveText("Repeat weekly");
    await page.getByTestId("repeat-link").click();
    const pick = page.getByTestId("repeat-pick");
    await expect(pick.locator('input[type="checkbox"]:checked')).toHaveCount(0); // nothing pre-ticked
    // Each slot shows its times under its name.
    await expect(pick.locator("label", { hasText: "Sat · Saturday morning" }).getByTestId("slot-times")).toHaveText("9:00 am–1:00 pm");
    await pick.getByLabel("Tue · Weekday evening").check();
    await pick.getByLabel("Sat · Saturday morning").check();
    await pick.getByRole("button", { name: "Preview" }).click();

    const preview = page.getByTestId("repeat-preview");
    await expect(preview).toContainText(/Adds \d+ shifts, Sat, Jan 9, 2027 to/);
    await expect(page.getByTestId("will-add")).toContainText("Tue · Weekday evening");
    await expect(page.getByTestId("will-add")).toContainText("6:00 pm–9:00 pm");
    await expect(page.getByTestId("will-add")).toContainText("9:00 am–1:00 pm");
    await expect(page.getByTestId("not-filled")).toContainText("Tue, Mar 16, 2027, Tue · Weekday evening, 6:00 pm–9:00 pm: holiday schedule");
    await expect(page.getByTestId("not-filled")).toContainText("(Spring break)");
    await expect(page.getByTestId("weeks-still-short")).toBeVisible(); // 2 a week is below the minimum of 3

    const n = Number((await preview.locator("h2").innerText()).match(/Adds (\d+)/)![1]);
    await page.getByTestId("repeat-apply").getByRole("button").click();
    await expect(page.getByTestId("added-notice")).toContainText(`Added ${n} shifts`);
    await expect(page).toHaveURL(/\/my-shifts\?week=2027-01-04/);

    await page.goto("/my-shifts?week=2027-02-01");
    await expect(shift(page, "2027-02-02")).toHaveAttribute("data-state", "signed-up");
    await expect(shift(page, "2027-02-06", 0)).toHaveAttribute("data-state", "signed-up");
    await expect(shift(page, "2027-02-04")).toHaveAttribute("data-state", "open");

    // Running it again adds nothing, and still nothing is pre-ticked.
    await page.goto("/my-shifts/repeat");
    const again = page.getByTestId("repeat-pick");
    await expect(again.locator('input[type="checkbox"]:checked')).toHaveCount(0);
    await again.getByLabel("Tue · Weekday evening").check();
    await again.getByLabel("Sat · Saturday morning").check();
    await again.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByTestId("repeat-preview")).toContainText("Nothing to add.");
  } finally {
    await clearSignups([a.id]);
  }
});

test("after the signup deadline: Repeat weekly is gone for members (planners keep it) and a drop needs a reason", async ({ page }) => {
  const a = await aMember();
  const mentor = await withDb(
    async (db) => (await db.query(`select id from "Person" where kind = 'MENTOR' and active and not "isPlanner" order by "displayName" limit 1`)).rows[0].id as string,
  );
  await clearSignups([a.id, mentor]);
  const deadline = await withDb(async (db) => (await db.query(`select "signupDeadline" from "Season" where "isActive"`)).rows[0].signupDeadline as Date);
  await withDb((db) => db.query(`update "Season" set "signupDeadline" = '2026-11-01T06:59:59Z' where "isActive"`));
  try {
    await signInAsId(page, a.id);
    await page.goto("/my-shifts?week=2027-02-01");
    await expect(page.getByTestId("repeat-link")).toHaveCount(0);
    // Stopping a weekly shift stays open.
    await expect(page.getByTestId("stop-link")).toHaveText("Stop repeating");
    await page.goto("/my-shifts/repeat");
    await expect(page.getByTestId("repeat-closed")).toContainText("Repeat weekly closed at the signup deadline");

    await page.goto("/my-shifts?week=2027-02-01");
    const tue = shift(page, "2027-02-02");
    await tue.getByTestId("sign-up").getByRole("button").click();
    await expect(tue).toHaveAttribute("data-state", "signed-up");
    await tue.getByTestId("drop").locator("summary").click();
    const form = tue.getByTestId("drop");
    await expect(form).toContainText("Reason (required)");
    await expect(form).toContainText("Only you, mentors and planners see this.");
    await expect(form).toContainText("The subteam's leads are told in its Slack channel.");
    await form.getByLabel("Conflict").check();
    await form.locator('input[name="note"]').fill("dentist");
    await form.getByRole("button", { name: "Drop this shift" }).click();
    await expect(tue).toHaveAttribute("data-state", "open");
    await expect(tue).toContainText("Dropped (Conflict)");

    await signInAs(page, "planner");
    await page.goto(`/planner/people/${a.id}?week=2027-02-01`);
    await expect(page.getByTestId("repeat-link")).toHaveCount(1);

    // A mentor's drop that leaves fewer than two mentors: warned in the drop form, then asked.
    await signInAsId(page, mentor);
    await page.goto("/my-shifts?week=2027-02-01");
    const fri = shift(page, "2027-02-05");
    await fri.getByTestId("sign-up").getByRole("button").click();
    await expect(fri).toHaveAttribute("data-state", "signed-up");
    await expect(fri.getByTestId("mentor-drop-warning")).toBeHidden();
    await fri.getByTestId("drop").locator("summary").click();
    await expect(fri.getByTestId("mentor-drop-warning")).toHaveText("Only 1 mentor is signed up. Dropping leaves this shift with fewer than 2 mentors.");
    await fri.getByTestId("drop").getByLabel("Sick").check();
    await fri.getByTestId("drop").getByRole("button", { name: "Drop this shift" }).click();
    const ask = page.getByRole("dialog");
    await expect(ask).toContainText("Drop anyway?");
    await ask.getByRole("button", { name: "Drop" }).click();
    await expect(fri).toHaveAttribute("data-state", "open");
  } finally {
    await withDb((db) => db.query(`update "Season" set "signupDeadline" = $1 where "isActive"`, [deadline]));
    await clearSignups([a.id, mentor]);
  }
});

test("an admin keeps Repeat weekly open after the signup deadline; its undo stays closed", async ({ page }) => {
  const a = await aMember();
  await clearSignups([a.id]);
  const deadline = await withDb(async (db) => (await db.query(`select "signupDeadline" from "Season" where "isActive"`)).rows[0].signupDeadline as Date);
  await withDb((db) => db.query(`update "Season" set "signupDeadline" = '2026-11-01T06:59:59Z' where "isActive"`));
  try {
    // Off: Home doesn't offer it, and says single shifts can still be added.
    await signInAsId(page, a.id);
    const card = page.getByTestId("home-not-signed-up");
    await expect(card).toContainText("but you can still add shifts");
    await expect(card.getByRole("link", { name: "Repeat weekly" })).toHaveCount(0);

    await signInAs(page, "admin");
    await page.goto("/admin/signups");
    const form = page.getByTestId("repeat-after-deadline-form");
    await expect(form.getByRole("switch")).not.toBeChecked();
    await form.getByRole("switch").check();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByRole("status")).toHaveText("Repeat weekly stays open after the signup deadline.");

    await signInAsId(page, a.id);
    await expect(card.getByRole("link", { name: "Repeat weekly" })).toBeVisible();
    await page.goto("/my-shifts?week=2027-02-01");
    await expect(page.getByTestId("repeat-link")).toHaveText("Repeat weekly");
    await repeatSlots(page, ["Tue · Weekday evening"]);
    await expect(page.getByTestId("undo-repeat")).toHaveCount(0);
    await page.goto("/my-shifts/repeat");
    await expect(page.getByTestId("repeat-pick")).toBeVisible();
    await expect(page.getByTestId("last-run")).toHaveCount(0);
  } finally {
    await withDb(async (db) => {
      await db.query(`update "Season" set "signupDeadline" = $1 where "isActive"`, [deadline]);
      await db.query(`update "AppSettings" set "repeatAfterDeadline" = false`);
    });
    await clearSignups([a.id]);
  }
});

/** Repeat weekly for oneself, from Sign up; returns how many shifts it added. */
async function repeatSlots(page: Page, slots: string[]) {
  await page.goto("/my-shifts/repeat");
  const pick = page.getByTestId("repeat-pick");
  for (const s of slots) await pick.getByLabel(s).check();
  await pick.getByRole("button", { name: "Preview" }).click();
  const n = Number((await page.getByTestId("repeat-preview").locator("h2").innerText()).match(/Adds (\d+)/)![1]);
  await page.getByTestId("repeat-apply").getByRole("button").click();
  await expect(page.getByTestId("added-notice")).toContainText(`Added ${n} shifts`);
  return n;
}

test("undo Repeat weekly: from the notice, and later from Repeat weekly", async ({ page }) => {
  const a = await aMember();
  await clearSignups([a.id]);
  try {
    await signInAsId(page, a.id);
    // A shift signed up for by hand is not part of the run.
    await page.goto("/my-shifts?week=2027-02-01");
    await shift(page, "2027-02-04").getByTestId("sign-up").getByRole("button").click();
    await expect(shift(page, "2027-02-04")).toHaveAttribute("data-state", "signed-up");

    const n = await repeatSlots(page, ["Tue · Weekday evening"]);
    await page.getByTestId("added-notice").getByTestId("undo-repeat").getByRole("button", { name: "Undo" }).click();
    const ask = page.getByRole("dialog");
    await expect(ask).toContainText("Undo Repeat weekly?");
    await ask.getByRole("button", { name: `Remove ${n} shifts` }).click();
    await expect(page.getByTestId("undone-notice")).toHaveText(`Removed ${n} shifts: Repeat weekly is undone.`);
    await page.goto("/my-shifts?week=2027-02-01");
    await expect(shift(page, "2027-02-02")).toHaveAttribute("data-state", "open");
    await expect(shift(page, "2027-02-02")).not.toContainText("Dropped"); // as if never signed up
    await expect(shift(page, "2027-02-04")).toHaveAttribute("data-state", "signed-up");

    // Later: the last run can be undone from Repeat weekly.
    const m = await repeatSlots(page, ["Sat · Saturday morning"]);
    await page.goto("/my-shifts/repeat");
    const last = page.getByTestId("last-run");
    await expect(last).toContainText(`still has ${m} shifts that can be undone`);
    await last.getByRole("button", { name: "Undo" }).click();
    await page.getByRole("dialog").getByRole("button", { name: `Remove ${m} shifts` }).click();
    await expect(page.getByTestId("undone-notice")).toContainText(`Removed ${m} shifts`);
    await page.goto("/my-shifts/repeat");
    await expect(page.getByTestId("last-run")).toHaveCount(0);
  } finally {
    await clearSignups([a.id]);
  }
});

test("stop repeating: preview by slot, drop them all, and after the deadline one reason for all", async ({ page }) => {
  const a = await aMember();
  await clearSignups([a.id]);
  const deadline = await withDb(async (db) => (await db.query(`select "signupDeadline" from "Season" where "isActive"`)).rows[0].signupDeadline as Date);
  try {
    await signInAsId(page, a.id);
    await repeatSlots(page, ["Tue · Weekday evening", "Sat · Saturday morning"]);

    await page.goto("/my-shifts/repeat");
    await page.getByTestId("repeat-mode").getByRole("link", { name: "Stop repeating" }).click();
    const pick = page.getByTestId("stop-pick");
    await expect(pick.locator("label", { hasText: "Tue · Weekday evening" }).getByTestId("slot-count")).toContainText(/6:00 pm–9:00 pm · \d+ shifts coming up/);
    await expect(pick).not.toContainText("Thu · Weekday evening"); // nothing to stop there
    await pick.getByLabel("Tue · Weekday evening").check();
    await pick.getByRole("button", { name: "Preview" }).click();
    const preview = page.getByTestId("stop-preview");
    await expect(preview).toContainText(/Drops \d+ shifts, Tue, Jan 12, 2027 to/);
    await expect(page.getByTestId("will-drop")).toContainText("Tue · Weekday evening");
    await expect(page.getByTestId("will-drop")).not.toContainText("Sat");
    await expect(page.getByTestId("stop-apply")).not.toContainText("Reason"); // none before the deadline
    const n = Number((await preview.getByRole("heading", { name: /^Drops / }).innerText()).match(/Drops (\d+)/)![1]);
    await page.getByTestId("stop-apply").getByRole("button", { name: `Drop ${n} shifts` }).click();
    await page.getByRole("dialog").getByRole("button", { name: `Drop ${n} shifts` }).click();
    await expect(page.getByTestId("dropped-notice")).toHaveText(`Dropped ${n} shifts. Stopped repeating.`);
    await page.goto("/my-shifts?week=2027-02-01");
    await expect(shift(page, "2027-02-02")).toHaveAttribute("data-state", "open");
    await expect(shift(page, "2027-02-06", 0)).toHaveAttribute("data-state", "signed-up");

    // After the deadline: Saturdays, with one reason for all of them.
    await withDb((db) => db.query(`update "Season" set "signupDeadline" = '2026-11-01T06:59:59Z' where "isActive"`));
    await page.reload();
    await page.getByTestId("stop-link").click();
    await page.getByTestId("stop-pick").getByLabel("Sat · Saturday morning").check();
    await page.getByTestId("stop-pick").getByRole("button", { name: "Preview" }).click();
    const form = page.getByTestId("stop-apply");
    await expect(form).toContainText("Reason, for all of them (required)");
    await expect(form).toContainText("told once, in its Slack channel, with the dates but not the reason");
    await form.getByLabel("Sick").check();
    await form.getByRole("button", { name: /^Drop \d+ shifts$/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^Drop \d+ shifts$/ }).click();
    await expect(page.getByTestId("dropped-notice")).toBeVisible();
    await page.goto("/my-shifts?week=2027-02-01");
    await expect(shift(page, "2027-02-06", 0)).toContainText("Dropped (Sick)");
  } finally {
    await withDb((db) => db.query(`update "Season" set "signupDeadline" = $1 where "isActive"`, [deadline]));
    await clearSignups([a.id]);
  }
});
