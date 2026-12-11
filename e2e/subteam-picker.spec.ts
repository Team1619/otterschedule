import { expect, test } from "@playwright/test";
import { clearSignups, signInAsId, withDb } from "./helpers";

// Someone on two subteams picks which ones they represent on each shift, one or both. The shift
// shows each of their subteams' counts, and the picker starts on the subteam they already use
// for that weekly shift.
async function twoSubteamMember() {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id,
              max(case when m."isPrimary" then s.id end) as primary_id, max(case when m."isPrimary" then s.name end) as primary_name,
              max(case when not m."isPrimary" then s.id end) as second_id, max(case when not m."isPrimary" then s.name end) as second_name
         from "Person" p join "SubteamMembership" m on m."personId" = p.id join "Subteam" s on s.id = m."subteamId"
        where p.kind = 'MEMBER' and p.active
        group by p.id having count(*) = 2 order by p.id limit 1`,
    );
    return rows[0] as { id: string; primary_id: string; primary_name: string; second_id: string; second_name: string };
  });
}

async function tuesdayEvening(date: string) {
  return withDb(async (db) => (await db.query(`select id from "Shift" where "localDate" = $1 and status = 'OPEN' limit 1`, [date])).rows[0].id as string);
}

test("each subteam's count shows, and the picker starts on the subteam used for that shift in other weeks", async ({ page }) => {
  const p = await twoSubteamMember();
  await clearSignups([p.id]);
  try {
    await signInAsId(page, p.id);
    await page.goto("/my-shifts?week=2027-02-08");
    const tuesday = page.locator(`[data-testid="shift"][data-shift-id="${await tuesdayEvening("2027-02-09")}"]`);
    const chip = (name: string) => tuesday.getByTestId("sign-up").getByRole("checkbox", { name });
    // No history: the primary subteam, and the line carries every subteam's count.
    await expect(chip(p.primary_name)).toBeChecked();
    await expect(chip(p.second_name)).not.toBeChecked();
    await expect(tuesday.getByTestId("shift-count")).toHaveText(new RegExp(`^Members: ${p.primary_name} \\d+ · ${p.second_name} \\d+$`));

    // Signed up for the Tuesday evening a week earlier under the second subteam...
    const earlier = await tuesdayEvening("2027-02-02");
    await withDb((db) =>
      db.query(`insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", "updatedAt") values ('e2e-picker', $1, $2, $3, $1, now())`, [
        p.id,
        earlier,
        p.second_id,
      ]),
    );
    // ...this week's Tuesday evening starts on it.
    await page.reload();
    await expect(chip(p.second_name)).toBeChecked();
    await expect(chip(p.primary_name)).not.toBeChecked();
    await tuesday.getByRole("button", { name: "Sign up" }).click();
    await expect(tuesday.getByTestId("signed-up")).toHaveText(p.second_name);
  } finally {
    await clearSignups([p.id]);
  }
});

test("signs up for both subteams at once, counted under each, and changes back to one", async ({ page }) => {
  const p = await twoSubteamMember();
  await clearSignups([p.id]);
  try {
    await signInAsId(page, p.id);
    await page.goto("/my-shifts?week=2027-02-08");
    const shiftId = await tuesdayEvening("2027-02-09");
    const tuesday = page.locator(`[data-testid="shift"][data-shift-id="${shiftId}"]`);
    const count = async () => {
      const m = new RegExp(`^Members: ${p.primary_name} (\\d+) · ${p.second_name} (\\d+)$`).exec((await tuesday.getByTestId("shift-count").textContent()) ?? "");
      return [Number(m![1]), Number(m![2])];
    };
    const [first, second] = await count();
    await tuesday.getByTestId("sign-up").getByRole("checkbox", { name: p.second_name }).check();
    await tuesday.getByRole("button", { name: "Sign up" }).click();
    await expect(tuesday.getByTestId("signed-up")).toHaveText(`${p.primary_name}, ${p.second_name}`);
    expect(await count()).toEqual([first + 1, second + 1]);
    const rows = await withDb((db) => db.query(`select count(*)::int as n from "Signup" where "personId" = $1 and "shiftId" = $2`, [p.id, shiftId]));
    expect(rows.rows[0].n).toBe(1);

    // More -> Change subteams: just the second one.
    await tuesday.getByTestId("more").locator("summary").click();
    const change = tuesday.getByTestId("change-subteam");
    await expect(change.getByRole("checkbox", { name: p.primary_name })).toBeChecked();
    await expect(change.getByRole("checkbox", { name: p.second_name })).toBeChecked();
    await change.getByRole("checkbox", { name: p.primary_name }).uncheck();
    await change.getByRole("button", { name: "Change subteams" }).click();
    await expect(tuesday.getByTestId("signed-up")).toHaveText(p.second_name);
    expect(await count()).toEqual([first, second + 1]);
  } finally {
    await clearSignups([p.id]);
  }
});

test("Repeat weekly signs up for both subteams on a weekly shift", async ({ page }) => {
  const p = await twoSubteamMember();
  await clearSignups([p.id]);
  try {
    await signInAsId(page, p.id);
    await page.goto("/my-shifts/repeat");
    const pick = page.getByTestId("repeat-pick");
    await pick.getByLabel("Tue · Weekday evening").check();
    const row = pick.locator("div", { has: page.getByLabel("Tue · Weekday evening") }).last();
    await expect(row.getByRole("checkbox", { name: p.primary_name })).toBeChecked();
    await row.getByRole("checkbox", { name: p.second_name }).check();
    await pick.getByRole("button", { name: "Preview" }).click();
    await page.getByTestId("repeat-apply").getByRole("button").click();
    await expect(page.getByTestId("added-notice")).toContainText("Added");

    const r = await withDb((db) =>
      db.query(
        `select s."subteamId", array(select x."subteamId" from "SignupSubteam" x where x."signupId" = s.id)::text[] as extras
           from "Signup" s where s."personId" = $1 and s.status = 'PLANNED'`,
        [p.id],
      ),
    );
    expect(r.rows.length).toBeGreaterThan(0);
    for (const row of r.rows) expect([row.subteamId, ...row.extras]).toEqual([p.primary_id, p.second_id]);
  } finally {
    await clearSignups([p.id]);
  }
});
