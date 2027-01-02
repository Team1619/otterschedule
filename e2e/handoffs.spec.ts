import { expect, test } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

/** A subteam with a lead and three more members; and a member with no lead role on another one. */
async function cast() {
  return withDb(async (db) => {
    const [t] = (
      await db.query(
        `select s.id, (select "personId" from "SubteamMembership" where "subteamId" = s.id and role = 'LEAD') as lead,
           array(select p.id from "SubteamMembership" m join "Person" p on p.id = m."personId"
                 where m."subteamId" = s.id and p.kind = 'MEMBER' and p.active order by p.id) as members
         from "Subteam" s where s."archivedAt" is null order by 3 desc`,
      )
    ).rows
      .filter((r) => r.lead && r.members.length >= 3)
      .slice(0, 1);
    const [other] = (
      await db.query(
        `select p.id from "Person" p where p.kind = 'MEMBER' and p.active and not p."isTeamLead"
         and not exists (select 1 from "SubteamMembership" m where m."personId" = p.id and (m.role <> 'NONE' or m."subteamId" = $1)) limit 1`,
        [t.id],
      )
    ).rows;
    const names = new Map((await db.query(`select id, "displayName" as name from "Person"`)).rows.map((r) => [r.id, r.name]));
    return { subteam: t.id as string, lead: t.lead as string, members: t.members as string[], other: other.id as string, name: (id: string) => names.get(id) as string };
  });
}

/** Signs someone up for the first shift on a date at a time, under the subteam. */
const signUp = (personId: string, subteam: string, date: string, start: string) =>
  withDb((db) =>
    db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", "updatedAt")
       select 'e2e-handoff-' || $1 || s.id, $1, s.id, $2, $1, now() from "Shift" s
       where s.status = 'OPEN' and s."localDate" = $3 and s."startLocal" = $4`,
      [personId, subteam, date, start],
    ),
  );

test("a lead sees where nobody carries the work over, and it clears once someone is on both shifts", async ({ page }) => {
  const c = await cast();
  const [a, b, d] = c.members;
  await clearSignups(c.members);
  try {
    await signUp(a, c.subteam, "2027-02-02", "18:00"); // Tue
    await signUp(b, c.subteam, "2027-02-04", "18:00"); // Thu: all new
    await signUp(b, c.subteam, "2027-02-06", "09:00"); // Sat morning: stays on
    await signUp(d, c.subteam, "2027-02-06", "12:00"); // Sat afternoon: new, but the shifts overlap

    await signInAsId(page, c.lead);
    await page.goto(`/subteam?subteam=${c.subteam}`);
    const card = page.getByTestId("handoff-gaps");
    await expect(card).toContainText("Nobody carries over (1)");
    await card.getByRole("link", { name: /Week of Feb 1/ }).click();

    await expect(page.getByTestId("handoff-week")).toHaveText("Week of Feb 1");
    const gaps = page.getByTestId("handoff-gaps");
    await expect(gaps.getByRole("listitem")).toHaveCount(1);
    await expect(gaps).toContainText("Tue, Feb 2, 6:00 pm → Thu, Feb 4, 6:00 pm");
    await expect(gaps).toContainText(`Leaving: ${c.name(a)}`);
    await expect(gaps).toContainText(`Coming in: ${c.name(b)}`);
    const row = page.getByTestId("handoff-row");
    // Every view of a shift shows its mentor state.
    await expect(page.getByTestId("handoff-table").getByTestId("mentor-flag")).not.toHaveCount(0);
    await expect(row.locator('[data-state="GAP"]')).toHaveText("Nobody");
    await expect(row.locator('[data-state="STAYS"]')).toHaveText("1 stays");
    await expect(row.locator('[data-state="MEETS"]')).toHaveText("Meet 60 min");

    // One of them joins the other shift: the work carries over.
    await signUp(a, c.subteam, "2027-02-04", "18:00");
    await page.reload();
    await expect(page.getByTestId("handoffs-clear")).toBeVisible();
    await expect(row.locator('[data-state="GAP"]')).toHaveCount(0);
  } finally {
    await clearSignups(c.members);
  }
});

test("a mentor on both shifts carries the work over, and is marked as a mentor", async ({ page }) => {
  const c = await cast();
  const [a, b] = c.members;
  const mentor = await withDb(async (db) => (await db.query(`select id from "Person" where kind = 'MENTOR' and active order by id limit 1`)).rows[0].id as string);
  const all = [...c.members, mentor];
  await clearSignups(all);
  try {
    await signUp(a, c.subteam, "2027-02-02", "18:00");
    await signUp(b, c.subteam, "2027-02-04", "18:00");
    await signUp(mentor, c.subteam, "2027-02-02", "18:00");

    await signInAsId(page, c.lead);
    await page.goto(`/coverage/handoffs?week=2027-02-01&subteam=${c.subteam}`);
    await expect(page.getByTestId("handoff-gaps")).toContainText(`${c.name(mentor)} (mentor)`);

    await signUp(mentor, c.subteam, "2027-02-04", "18:00");
    await page.reload();
    await expect(page.getByTestId("handoffs-clear")).toBeVisible();
    await expect(page.getByTestId("handoff-row").locator('[data-state="STAYS"]')).toHaveText("1 stays");
    const row = page.getByTestId("handoff-person").filter({ hasText: c.name(mentor) });
    await expect(row.getByText("Mentor", { exact: true })).toBeVisible();
    // A member lead may not open a mentor's season.
    await expect(row.getByRole("link")).toHaveCount(0);
  } finally {
    await clearSignups(all);
  }
});

test("a person's season shows each shift's mentor state to a lead, never to a member without a lead role", async ({ page }) => {
  const c = await cast();
  await clearSignups([c.other, c.members[0]]);
  try {
    for (const id of [c.other, c.members[0]]) await signUp(id, c.subteam, "2027-02-02", "18:00");
    await signInAsId(page, c.lead);
    await page.goto(`/coverage/person/${c.members[0]}`);
    await expect(page.getByTestId("mentor-flag")).toHaveCount(1);

    await signInAsId(page, c.other);
    await page.goto(`/coverage/person/${c.other}`);
    await expect(page.getByTestId("season-totals")).toContainText("1 shift this season");
    await expect(page.getByTestId("mentor-flag")).toHaveCount(0);
    await expect(page.getByTestId("mentor-seats")).toHaveCount(0);
  } finally {
    await clearSignups([c.other, c.members[0]]);
  }
});

test("Handoffs is for leads, team leads, mentors and planners, each for the subteams they may see", async ({ page }) => {
  const c = await cast();
  await signInAsId(page, c.other);
  expect((await page.request.get("/coverage/handoffs")).status()).toBe(404);
  await page.goto("/coverage");
  await expect(page.getByTestId("coverage-views")).not.toContainText("Handoffs");

  // A lead gets only their own subteams, whatever the address says.
  await signInAsId(page, c.lead);
  const theirs = await withDb(async (db) => (await db.query(`select "subteamId" as id from "SubteamMembership" where "personId" = $1 and role in ('LEAD', 'ASSISTANT_LEAD')`, [c.lead])).rows.length);
  await page.goto("/coverage/handoffs?subteam=someone-elses");
  await expect(page.getByTestId("chip-row").getByRole("link")).toHaveCount(theirs);

  const all = await withDb(async (db) => Number((await db.query(`select count(*) from "Subteam" where "archivedAt" is null`)).rows[0].count));
  for (const who of ["team-lead", "mentor", "planner"]) {
    await signInAs(page, who);
    await page.goto("/coverage/handoffs");
    await expect(page.getByTestId("chip-row").getByRole("link")).toHaveCount(all);
  }
});
