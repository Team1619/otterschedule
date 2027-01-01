import { expect, test } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

/** Two mentors on one subteam (neither a planner), and that subteam's member lead. */
async function cast() {
  return withDb(async (db) => {
    const [t] = (
      await db.query(
        `select s.id, s.name, array_agg(p.id order by p.id) as mentors, max(p."displayName") as x,
           (select "personId" from "SubteamMembership" where "subteamId" = s.id and role = 'LEAD') as lead
         from "Subteam" s join "SubteamMembership" m on m."subteamId" = s.id join "Person" p on p.id = m."personId"
         where s."archivedAt" is null and p.kind = 'MENTOR' and p.active and not p."isPlanner" and not p."isAdmin" group by s.id order by count(*) desc, s.name`,
      )
    ).rows.filter((r) => r.lead);
    const name = (await db.query(`select "displayName" as n from "Person" where id = $1`, [t.mentors[0]])).rows[0].n as string;
    const other = (await db.query(`select id from "Subteam" where id <> $1 and "archivedAt" is null
      and id not in (select "subteamId" from "SubteamMembership" where "personId" = $2) order by name limit 1`, [t.id, t.lead])).rows[0].id as string;
    return { subteam: t.id as string, subteamName: t.name as string, mentor: t.mentors[0] as string, name, lead: t.lead as string, other };
  });
}

test("a mentor signed up for too much is warned, and only planners see it; the limits are settings", async ({ page }) => {
  const c = await cast();
  await clearSignups([c.mentor]);
  await withDb((db) =>
    db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", "updatedAt")
       select 'e2e-limits-' || s.id, $1, s.id, $2, $1, now() from "Shift" s
       where s.status = 'OPEN' and s."localDate" between '2027-01-28' and '2027-02-02'`,
      [c.mentor, c.subteam],
    ),
  );
  try {
    // The mentor, on their own Sign up.
    await signInAsId(page, c.mentor);
    await page.goto("/my-shifts?week=2027-01-25");
    await expect(page.getByTestId("week-long-run")).toContainText("6 days in a row from Thu, Jan 28");

    // The subteam's lead sees members only.
    await signInAsId(page, c.lead);
    await page.goto(`/subteam?subteam=${c.subteam}`);
    await expect(page.getByTestId("heavy-weeks")).not.toContainText(c.name);

    // A planner: on Home, and by name on Workload and My subteam.
    await signInAs(page, "planner");
    await page.goto("/");
    await page.getByTestId("attention-heavy-all").click();
    await expect(page.getByTestId("workload-flagged")).toContainText(c.name);
    await page.goto(`/subteam?subteam=${c.subteam}`);
    await expect(page.getByTestId("heavy-weeks")).toContainText(c.name);

    // Higher limits for mentors: nothing to flag.
    await page.goto("/planner/season");
    await page.locator('input[name="mentorMaxShiftsPerWeek"]').fill("0");
    await page.locator('input[name="mentorLongRunDays"]').fill("1");
    await page.getByTestId("season-form").getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("season-form").getByRole("alert")).toContainText("at least 2, or 0");
    await page.locator('input[name="mentorLongRunDays"]').fill("10");
    await page.getByTestId("season-form").getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("season-form").getByRole("status")).toContainText("Season settings saved.");
    await page.goto(`/subteam?subteam=${c.subteam}`);
    await expect(page.getByTestId("heavy-weeks")).toContainText("10 or more days in a row for mentors");
    await expect(page.getByTestId("heavy-weeks")).not.toContainText(c.name);
  } finally {
    await withDb((db) => db.query(`update "Season" set "mentorMaxShiftsPerWeek" = 7, "mentorLongRunDays" = 6 where "isActive"`));
    await clearSignups([c.mentor]);
  }
});

test("a subteam's leads and mentors set its targets; nobody else can", async ({ page }) => {
  const c = await cast();
  const read = () => withDb(async (db) => (await db.query(`select id, "memberMin", "memberGoal", "memberOptimal", "memberCap" from "Subteam" where id = any($1) order by id`, [[c.subteam, c.other]])).rows);
  const before = await read();
  await withDb((db) => db.query(`update "Subteam" set "memberMin" = null, "memberGoal" = null, "memberOptimal" = null, "memberCap" = null where id = $1`, [c.subteam]));
  try {
    await signInAsId(page, c.lead);
    await page.goto(`/subteam?subteam=${c.subteam}`);
    const card = page.getByTestId("subteam-targets");
    await expect(card).toContainText("No targets set.");
    await card.locator("summary").click();
    for (const [k, v] of Object.entries({ memberMin: 1, memberGoal: 3, memberOptimal: 2, memberCap: 6 })) await card.locator(`input[name="${k}"]`).fill(String(v));
    await card.getByRole("button", { name: "Add member targets" }).click();
    await expect(card.getByRole("alert")).toContainText("minimum ≤ goal ≤ optimal ≤ cap");
    await card.locator('input[name="memberOptimal"]').fill("4");
    await card.getByRole("button", { name: "Add member targets" }).click();
    await expect(card.getByTestId("targets-summary")).toHaveText("Minimum 1 · goal 3 · optimal 4 · cap 6");

    // The same form, pointed at a subteam they do not lead: the server refuses.
    const others = (await read()).find((r) => r.id === c.other);
    await card.locator(`[data-testid="targets-${c.subteamName}"] input[name="id"]`).evaluate((el, id) => ((el as HTMLInputElement).value = id), c.other);
    await card.getByRole("button", { name: "Save targets" }).click();
    await expect(card).toContainText("Only this subteam's leads, its mentors and planners can do that.");
    expect((await read()).find((r) => r.id === c.other)).toEqual(others);

    // A mentor on the subteam changes them.
    await signInAsId(page, c.mentor);
    await page.goto(`/subteam?subteam=${c.subteam}`);
    await card.locator("summary").click();
    await card.locator('input[name="memberCap"]').fill("8");
    await card.getByRole("button", { name: "Save targets" }).click();
    await expect(card.getByTestId("targets-summary")).toContainText("cap 8");

    // A team lead only looks.
    await signInAs(page, "team-lead");
    await page.goto(`/subteam?subteam=${c.subteam}`);
    await expect(card.getByTestId("targets-summary")).toContainText("cap 8");
    await expect(card.locator("form")).toHaveCount(0);
  } finally {
    for (const r of before) {
      await withDb((db) => db.query(`update "Subteam" set "memberMin" = $2, "memberGoal" = $3, "memberOptimal" = $4, "memberCap" = $5 where id = $1`, [r.id, r.memberMin, r.memberGoal, r.memberOptimal, r.memberCap]));
    }
  }
});
