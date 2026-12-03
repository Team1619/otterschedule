import { expect, test, type Page } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

// Week of Mon Feb 15, 2027 (Presidents' Day is a full day; Tue Feb 16 is a normal evening).
const TUE = "2027-02-16";

interface Cast {
  tue: string;
  thu: string;
  mentors: { id: string; subteam: string }[];
  members: { id: string; name: string; subteam: string }[];
  lead: { id: string; subteam: string };
  otherLead: { id: string; subteam: string };
}

async function cast(): Promise<Cast> {
  return withDb(async (db) => {
    const one = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows;
    const [tue] = await one(`select id from "Shift" where "localDate" = $1`, [TUE]);
    const [thu] = await one(`select id from "Shift" where "localDate" = '2027-02-18'`);
    const mentors = await one(
      `select p.id, m."subteamId" as subteam from "Person" p join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
       where p.kind = 'MENTOR' and not p."isPlanner" order by p."displayName" limit 2`,
    );
    const leads = await one(
      `select p.id, m."subteamId" as subteam from "Person" p join "SubteamMembership" m on m."personId" = p.id
       where p.kind = 'MEMBER' and m.role = 'LEAD' order by p."displayName" limit 2`,
    );
    const members = await one(
      `select p.id, p."displayName" as name, m."subteamId" as subteam from "Person" p join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
       where p.kind = 'MEMBER' and m.role = 'NONE' and m."subteamId" = $1 order by p."displayName"`,
      [leads[0].subteam],
    );
    return { tue: tue.id, thu: thu.id, mentors, members, lead: leads[0], otherLead: leads[1] };
  });
}

async function insert(personId: string, shiftId: string, subteamId: string, extra: { status?: string; reason?: string; note?: string } = {}) {
  await withDb((db) =>
    db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", status, reason, "reasonNote", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $3, $1, $4, $5, $6, now())`,
      [personId, shiftId, subteamId, extra.status ?? "PLANNED", extra.reason ?? null, extra.note ?? null],
    ),
  );
}

// The shift in the week list (the Mentor gaps list links to the same shift).
const counts = (page: Page, id: string) => page.locator(`[data-testid="coverage-shift"][href="/coverage/shift/${id}"]`);

test("coverage lives on the Coverage tab only; the flag and Mentor gaps are hidden from members without a lead role", async ({ page }) => {
  const c = await cast();
  const people = [...c.mentors.map((m) => m.id), ...c.members.map((s) => s.id)];
  await clearSignups(people);
  try {
    await insert(c.mentors[0].id, c.tue, c.mentors[0].subteam);
    await insert(c.mentors[1].id, c.tue, c.mentors[1].subteam);
    await insert(c.members[0].id, c.tue, c.members[0].subteam);
    await insert(c.members[1].id, c.tue, c.members[1].subteam);

    // A member without a lead role: counts, but never the flag or Mentor gaps.
    await signInAs(page, "member");
    await page.goto(`/coverage?week=${TUE}`);
    await expect(counts(page, c.tue).getByTestId("counts")).toContainText("2 mentors · 2 members · 4 at HQ");
    await expect(page.getByTestId("mentor-flag")).toHaveCount(0);
    await expect(page.getByTestId("mentor-gaps")).toHaveCount(0);
    await page.goto(`/coverage/shift/${c.thu}`);
    await expect(page.getByTestId("mentor-flag")).toHaveCount(0);

    // By subteam (the old Selector tab).
    await page.goto(`/coverage?week=${TUE}&subteam=${c.members[0].subteam}`);
    await expect(counts(page, c.tue).getByTestId("counts")).toContainText(": 0 mentors, 2 members");

    // A mentor drops: they are warned first, and Sign up shows no flag.
    await signInAsId(page, c.mentors[0].id);
    await page.goto(`/my-shifts?week=${TUE}`);
    const tue = page.locator(`[data-date="${TUE}"]`).getByTestId("shift").first();
    // The warning comes only when dropping: no standing flag on the shift.
    await expect(tue.getByTestId("mentor-drop-warning")).toHaveCount(0);
    await tue.getByTestId("drop").getByRole("button", { name: "Drop" }).click();
    const ask = page.getByRole("dialog");
    await expect(ask).toContainText("Drop anyway?");
    await expect(ask).toContainText("Only 2 mentors are signed up. Dropping leaves this shift with fewer than 2 mentors.");
    await ask.getByRole("button", { name: "Drop" }).click();
    await expect(tue).toHaveAttribute("data-state", "open");
    await expect(page.getByTestId("mentor-flag")).toHaveCount(0);

    // Calendar: no flag and no month marker.
    await page.goto(`/calendar?view=week&date=${TUE}`);
    await expect(page.getByTestId("mentor-flag")).toHaveCount(0);
    await page.goto(`/calendar?view=month&date=${TUE}`);
    await expect(page.getByTestId("month-flag")).toHaveCount(0);

    // The mentor, and a member lead, see the flag and Mentor gaps on Coverage.
    for (const who of [c.mentors[0].id, c.lead.id]) {
      await signInAsId(page, who);
      await page.goto(`/coverage?week=${TUE}`);
      await expect(counts(page, c.tue).getByTestId("mentor-flag")).toContainText("1 of 2 mentors");
      await page.getByTestId("mentor-gaps").locator(":scope > summary").click();
      await expect(page.locator('[data-testid="mentor-gap-week"][data-week="2027-02-15"]')).toContainText("Tue 16, 6:00 pm");
      await page.goto(`/coverage/shift/${c.tue}`);
      await expect(page.getByTestId("mentor-flag")).toContainText("1 of 2 mentors");
    }

    // The planner's Short shifts page moved to Coverage; the planner's shift page has no flag.
    await signInAs(page, "planner");
    expect((await page.goto("/planner/short-shifts"))?.status()).toBe(404);
    await page.goto("/planner");
    await expect(page.locator("main")).not.toContainText("Short shifts");
    await page.goto(`/planner/shifts/${c.tue}`);
    await expect(page.getByTestId("mentor-flag")).toHaveCount(0);
  } finally {
    await clearSignups(people);
  }
});

test("roster: names and running late for all; reasons and notes for mentors; who dropped for leads too", async ({ page }) => {
  const c = await cast();
  const people = [c.mentors[0].id, c.members[0].id, c.members[1].id];
  await clearSignups(people);
  try {
    await insert(c.mentors[0].id, c.tue, c.mentors[0].subteam);
    await insert(c.members[0].id, c.tue, c.members[0].subteam, { reason: "LATE", note: "bus is slow" });
    await insert(c.members[1].id, c.tue, c.members[1].subteam, { status: "DROPPED", reason: "SICK", note: "flu shot" });
    const main = page.locator("main");

    // A member without a lead role: names and "Running late", nothing else.
    await signInAs(page, "member");
    await page.goto(`/coverage/shift/${c.tue}`);
    await expect(page.getByTestId("roster")).toContainText(c.members[0].name);
    await expect(page.getByTestId("running-late")).toHaveText("Running late");
    await expect(page.getByTestId("dropped")).toHaveCount(0);
    for (const secret of ["bus is slow", "flu shot", c.members[1].name, "Sick", "Dropped", "@"]) await expect(main).not.toContainText(secret);
    expect(await (await page.request.get(`/coverage/shift/${c.tue}`)).text()).not.toMatch(/bus is slow|flu shot|SICK/);

    // A member lead: also who dropped, but no reason or note.
    await signInAsId(page, c.lead.id);
    await page.goto(`/coverage/shift/${c.tue}`);
    await expect(page.getByTestId("dropped")).toContainText(c.members[1].name);
    for (const secret of ["bus is slow", "flu shot", "Sick", "@"]) await expect(main).not.toContainText(secret);
    expect(await (await page.request.get(`/coverage/shift/${c.tue}`)).text()).not.toMatch(/bus is slow|flu shot|SICK/);

    // A mentor and a planner: reasons and notes too; never emails.
    for (const who of [c.mentors[1].id, "planner"]) {
      if (who === "planner") await signInAs(page, "planner");
      else await signInAsId(page, who);
      await page.goto(`/coverage/shift/${c.tue}`);
      await expect(page.getByTestId("roster")).toContainText("Running late: bus is slow");
      await expect(page.getByTestId("dropped")).toContainText("Sick: flu shot");
      await expect(main).not.toContainText("@");
    }
  } finally {
    await clearSignups(people);
  }
});

test("My subteam: its leads, its mentors and planners; Not signed up lists members only, on every subteam they're in", async ({ page }) => {
  const c = await cast();
  const { subteamMentor, subteamMentorNames, outsiderMentor, secondary } = await withDb(async (db) => {
    const rows = (sql: string, args: unknown[]) => db.query(sql, args).then((r) => r.rows);
    const mentorsHere = await rows(
      `select p.id, p."displayName" as name from "Person" p join "SubteamMembership" m on m."personId" = p.id
       where p.kind = 'MENTOR' and not p."isPlanner" and m."subteamId" = $1 order by p."displayName"`,
      [c.lead.subteam],
    );
    const [outsider] = await rows(
      `select p.id from "Person" p where p.kind = 'MENTOR' and not p."isPlanner"
       and not exists (select 1 from "SubteamMembership" m where m."personId" = p.id and m."subteamId" = $1) order by p."displayName" limit 1`,
      [c.lead.subteam],
    );
    const [sec] = await rows(
      `select p.id, p."displayName" as name, m."subteamId" as subteam from "Person" p join "SubteamMembership" m on m."personId" = p.id and not m."isPrimary"
       where p.kind = 'MEMBER' order by p."displayName" limit 1`,
      [],
    );
    return {
      subteamMentor: mentorsHere[0] as { id: string },
      subteamMentorNames: mentorsHere.map((m: { name: string }) => m.name) as string[],
      outsiderMentor: outsider as { id: string },
      secondary: sec as { id: string; name: string; subteam: string },
    };
  });
  await clearSignups([secondary.id, ...c.members.map((m) => m.id)]);

  await signInAsId(page, c.lead.id);
  await page.goto("/subteam");
  await expect(page.getByTestId("not-signed-up")).toContainText(c.members[0].name);
  for (const name of subteamMentorNames) await expect(page.getByTestId("not-signed-up")).not.toContainText(name);
  await expect(page.getByTestId("no-lead-days")).toHaveCount(0); // moved to Coverage
  expect((await page.goto(`/subteam?subteam=${c.otherLead.subteam}`))?.status()).toBe(404);
  // Days without the lead: on Coverage, for the lead's own subteam only.
  await page.goto("/coverage");
  await expect(page.getByTestId("no-lead-subteam")).toHaveCount(1);
  await expect(page.locator(`[data-testid="no-lead-subteam"][data-subteam="${c.lead.subteam}"]`)).toHaveCount(1);

  // Any mentor on the subteam sees it; a mentor elsewhere does not.
  expect(subteamMentor, "the seed puts a mentor on the lead's subteam").toBeDefined();
  await signInAsId(page, subteamMentor.id);
  expect((await page.goto(`/subteam?subteam=${c.lead.subteam}`))?.status()).toBe(200);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My subteam" })).toHaveCount(1);
  await signInAsId(page, outsiderMentor.id);
  expect((await page.goto(`/subteam?subteam=${c.lead.subteam}`))?.status()).toBe(404);

  await signInAs(page, "member");
  expect((await page.goto("/subteam"))?.status()).toBe(404);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My subteam" })).toHaveCount(0);
  await page.goto("/coverage");
  await expect(page.getByTestId("no-lead-days")).toHaveCount(0);

  // Planners pick any subteam; a member on two subteams is chased on both.
  await signInAs(page, "planner");
  expect((await page.goto(`/subteam?subteam=${c.otherLead.subteam}`))?.status()).toBe(200);
  await page.goto(`/subteam?subteam=${secondary.subteam}`);
  await expect(page.getByTestId("not-signed-up")).toContainText(secondary.name);
});

test("no page a member or member lead can fetch contains other people's reasons, notes or emails", async ({ page }) => {
  // Checks the raw responses, including the data Next.js ships to the browser, not just what
  // is visible on screen.
  const c = await cast();
  const [dropper, teammate] = c.members;
  const people = [dropper.id, c.mentors[0].id];
  await clearSignups(people);
  try {
    await insert(dropper.id, c.tue, dropper.subteam, { status: "DROPPED", reason: "SICK", note: "SECRETNOTE-flu" });
    await insert(c.mentors[0].id, c.tue, c.mentors[0].subteam, { reason: "LATE", note: "SECRETNOTE-traffic" });
    const email = await withDb(
      async (db) => (await db.query(`select email from "Person" where id = $1`, [dropper.id])).rows[0].email as string,
    );
    const routes = [
      `/coverage?week=${TUE}`,
      `/coverage/shift/${c.tue}`,
      `/my-shifts?week=${TUE}`,
      `/calendar?view=week&date=${TUE}`,
      "/subteam",
      "/",
    ];
    for (const who of [teammate.id, c.lead.id]) {
      await signInAsId(page, who);
      for (const route of routes) {
        const body = await (await page.request.get(route)).text();
        for (const secret of ["SECRETNOTE", "reasonNote", email]) {
          expect(body.includes(secret), `${route} contains ${secret}`).toBe(false);
        }
      }
    }
  } finally {
    await clearSignups(people);
  }
});
