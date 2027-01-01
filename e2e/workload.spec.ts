import { expect, test } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

// A busy stretch of the example season: Thu, Jan 28 to Tue, Feb 2, 2027 has a shift every day.
const FROM = "2027-01-28";
const TO = "2027-02-02";

/** A subteam with a member lead, a plain member on it, and a plain member who is not. */
async function cast() {
  return withDb(async (db) => {
    const plain = `p.kind = 'MEMBER' and p.active and not p.pending and not p."isTeamLead"
      and not exists (select 1 from "SubteamMembership" x where x."personId" = p.id and x.role <> 'NONE')`;
    const [busy] = (
      await db.query(
        `select p.id, p."displayName" as name, m."subteamId" as subteam from "Person" p
         join "SubteamMembership" m on m."personId" = p.id and m."isPrimary" where ${plain} order by p."displayName" desc limit 1`,
      )
    ).rows;
    const [lead] = (await db.query(`select "personId" as id from "SubteamMembership" where "subteamId" = $1 and role = 'LEAD'`, [busy.subteam])).rows;
    const [other] = (
      await db.query(
        `select p.id, p."displayName" as name from "Person" p where ${plain}
         and not exists (select 1 from "SubteamMembership" x where x."personId" = p.id and x."subteamId" = $1) order by p."displayName" limit 1`,
        [busy.subteam],
      )
    ).rows;
    const [mentor] = (await db.query(`select id from "Person" where kind = 'MENTOR' and not "isPlanner" and active order by "displayName" desc limit 1`)).rows;
    return { busy, lead: lead.id as string, other, mentor: mentor.id as string } as {
      busy: { id: string; name: string; subteam: string };
      lead: string;
      other: { id: string; name: string };
      mentor: string;
    };
  });
}

const signUpForEverything = (person: { id: string; subteam: string }) =>
  withDb((db) =>
    db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", "updatedAt", reason, "reasonNote")
       select 'e2e-workload-' || s.id, $1, s.id, $2, $1, now(), 'LATE', 'private e2e note'
       from "Shift" s where s.status = 'OPEN' and s."localDate" between $3 and $4`,
      [person.id, person.subteam, FROM, TO],
    ),
  );

test("leads and mentors see who is doing too much, and only those they may", async ({ page }) => {
  const { busy, lead, other, mentor } = await cast();
  await clearSignups([busy.id, other.id]);
  await signUpForEverything(busy);
  try {
    // The subteam's lead: flagged on My subteam, and on Workload, which starts with their subteam.
    await signInAsId(page, lead);
    await page.goto(`/subteam?subteam=${busy.subteam}`);
    await expect(page.getByTestId("heavy-weeks")).toContainText(busy.name);
    await page.getByRole("link", { name: "Workload" }).click();
    const row = page.getByTestId("workload-row").filter({ hasText: busy.name });
    await expect(row).toBeVisible();
    await expect(page.getByTestId("workload-flagged")).toContainText("6 days in a row from Thu, Jan 28");
    await expect(page.getByTestId("workload-table")).not.toContainText(other.name);

    // Their season: totals, the warning and every shift, but no note, and no way to edit.
    await row.getByRole("link").click();
    await expect(page.getByTestId("person-name")).toContainText(busy.name);
    await expect(page.getByTestId("season-warnings")).toContainText("6 days in a row from Thu, Jan 28");
    await expect(page.locator(`[data-testid="season-week"][data-week="2027-01-25"]`)).toContainText("Thu, Jan 28");
    await expect(page.locator("main")).not.toContainText("private e2e note");
    await expect(page.locator("main")).not.toContainText("@");
    await expect(page.getByRole("link", { name: "Change their signups" })).toHaveCount(0);
    // Not someone on another subteam, nor a mentor, whatever the address says.
    for (const id of [other.id, mentor]) expect((await page.request.get(`/coverage/person/${id}`)).status()).toBe(404);
    await page.goto(`/coverage/workload?p=${other.id}&p=${mentor}`);
    await expect(page.getByTestId("workload-table")).not.toContainText(other.name);

    // A plain member: no Workload, nobody else's season, but their own.
    await signInAsId(page, other.id);
    expect((await page.request.get("/coverage/workload")).status()).toBe(404);
    expect((await page.request.get(`/coverage/person/${busy.id}`)).status()).toBe(404);
    expect((await page.request.get(`/coverage/person/${other.id}`)).status()).toBe(200);

    // A mentor: every member, no other mentor.
    await signInAsId(page, mentor);
    await page.goto("/coverage/workload?subteam=all");
    await expect(page.getByTestId("workload-row").first()).toContainText(busy.name); // heaviest first
    await expect(page.getByTestId("workload-table")).toContainText(other.name);

    // A planner gets there too, with a way to edit.
    await signInAs(page, "planner");
    await page.goto(`/coverage/person/${busy.id}`);
    await expect(page.getByRole("link", { name: "Change their signups" })).toHaveAttribute("href", `/planner/people/${busy.id}`);
    expect((await page.request.get(`/coverage/person/${mentor}`)).status()).toBe(200);
  } finally {
    await clearSignups([busy.id, other.id]);
  }
});

test("a team lead looks at everyone, compares picked people, and changes nothing extra", async ({ page }) => {
  const { busy, other, mentor } = await cast();
  await signInAs(page, "team-lead");
  await page.goto("/coverage/workload?subteam=all");
  await expect(page.getByTestId("workload-table")).toContainText(busy.name);

  // Pick two people from different subteams.
  await page.goto(`/coverage/workload?subteam=${busy.subteam}`);
  const choose = page.getByTestId("choose-people");
  await choose.locator("summary").click();
  for (const p of [busy, other]) {
    await choose.getByLabel("Find people").fill(p.name.toLowerCase());
    await choose.getByTestId("people-matches").getByRole("button", { name: p.name }).click();
  }
  // A whole subteam at once, then taken back.
  await choose.getByLabel("Find people").fill("strat");
  await choose.getByRole("button", { name: /^Add all \d+$/ }).click();
  await expect(choose.getByTestId("people-picked").getByRole("listitem")).not.toHaveCount(2);
  await choose.getByRole("button", { name: "Clear" }).click();
  await expect(choose.getByRole("button", { name: "Show these people" })).toBeDisabled();
  for (const p of [busy, other]) {
    await choose.getByLabel("Find people").fill(p.name);
    await choose.getByLabel("Find people").press("Enter");
  }
  await expect(choose.getByTestId("people-picked").getByRole("listitem")).toHaveCount(2);
  await choose.getByRole("button", { name: "Show these people" }).click();
  await expect(page.getByTestId("workload-row")).toHaveCount(2);
  // The picks stay in the picker, to add to or take from.
  await choose.locator("summary").click();
  await choose.getByRole("button", { name: `Remove ${other.name}` }).click();
  await choose.getByRole("button", { name: "Show these people" }).click();
  await expect(page.getByTestId("workload-row")).toHaveCount(1);

  expect((await page.request.get(`/coverage/person/${other.id}`)).status()).toBe(200);
  expect((await page.request.get(`/coverage/person/${mentor}`)).status()).toBe(404);

  // Any subteam, without the tools that change it.
  await page.goto(`/subteam?subteam=${busy.subteam}`);
  await expect(page.getByTestId("not-signed-up")).toBeVisible();
  await expect(page.getByTestId("subteam-calendar")).toHaveCount(0);
  await expect(page.getByTestId("star-chart-import")).toHaveCount(0);
  expect((await page.request.get("/planner")).status()).toBe(404);
});

test("By day lists everyone once with all their shifts, for any member", async ({ page }) => {
  const { busy, other } = await cast();
  await clearSignups([busy.id]);
  await signUpForEverything(busy);
  try {
    await signInAsId(page, other.id);
    await page.goto("/coverage?week=2027-01-25");
    await page.locator('[data-date="2027-01-30"]').getByTestId("day-link").click();
    await expect(page.getByTestId("day-label")).toHaveText("Saturday, Jan 30");
    const row = page.getByTestId("day-person").filter({ hasText: busy.name });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("9:00 am–1:00 pm");
    await expect(row).toContainText("12:00 pm–5:00 pm");
    await expect(row).toContainText("Running late");
    await expect(page.locator("main")).not.toContainText("private e2e note");
    await expect(row.getByRole("link")).toHaveCount(0); // not theirs to open
    await expect(page.getByTestId("coverage-views")).not.toContainText("Workload");

    // Filters: the subteam they are on, and mentors only.
    await page.goto(`/coverage/day?date=2027-01-30&subteam=${busy.subteam}`);
    await expect(row).toHaveCount(1);
    await page.getByRole("link", { name: "Mentors", exact: true }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole("link", { name: "Everyone", exact: true }).click();

    // The arrows skip days without shifts: Wed, Feb 3 has none.
    await page.goto("/coverage/day?date=2027-02-02");
    await page.getByRole("link", { name: "Next day with shifts" }).click();
    await expect(page.getByTestId("day-label")).toHaveText("Thursday, Feb 4");
  } finally {
    await clearSignups([busy.id]);
  }
});
