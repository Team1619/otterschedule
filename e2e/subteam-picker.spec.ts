import { expect, test } from "@playwright/test";
import { clearSignups, signInAsId, withDb } from "./helpers";

// Someone on two subteams picks which one they represent on each shift. The shift shows each of
// their subteams' counts, and the picker starts on the subteam they already use for that weekly shift.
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
    const picker = tuesday.getByLabel("Subteam");
    // No history: the primary subteam, and every option carries its count.
    await expect(picker).toHaveValue(p.primary_id);
    await expect(picker.locator("option")).toHaveText([p.primary_name, p.second_name]);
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
    await expect(tuesday.getByLabel("Subteam")).toHaveValue(p.second_id);
    await tuesday.getByRole("button", { name: "Sign up" }).click();
    await expect(tuesday.getByTestId("signed-up")).toHaveText(p.second_name);
  } finally {
    await clearSignups([p.id]);
  }
});
