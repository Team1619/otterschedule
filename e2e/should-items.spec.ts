import { expect, request as playwrightRequest, test } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";

async function cast() {
  return withDb(async (db) => {
    const { rows: leads } = await db.query(
      `select p.id, m."subteamId" as subteam, st.name as "subteamName" from "Person" p
       join "SubteamMembership" m on m."personId" = p.id join "Subteam" st on st.id = m."subteamId"
       where p.kind = 'MEMBER' and m.role = 'LEAD' and st.name = 'Fabrication'`,
    );
    const lead = leads[0];
    const { rows: members } = await db.query(
      `select p.id, p."displayName" as name, p.email from "Person" p join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
       where m."subteamId" = $1 and m.role = 'NONE' and p.kind = 'MEMBER' order by p."displayName"`,
      [lead.subteam],
    );
    const { rows: others } = await db.query(
      `select p.id from "Person" p join "SubteamMembership" m on m."personId" = p.id and m.role = 'LEAD' where m."subteamId" <> $1 limit 1`,
      [lead.subteam],
    );
    return { lead, a: members[0], b: members[1], otherLead: others[0] };
  });
}

async function insert(personId: string, date: string, code: string, subteamId: string, extra: { status?: string; note?: string } = {}) {
  await withDb((db) =>
    db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", status, reason, "reasonNote", "updatedAt")
       select gen_random_uuid()::text, $1, s.id, $4, $1, $5, $6, $7, now() from "Shift" s where s."localDate" = $2 and s.code = $3`,
      [personId, date, code, subteamId, extra.status ?? "PLANNED", extra.note ? "SICK" : null, extra.note ?? null],
    ),
  );
}

test("subteam calendar feed lists names; CSV export for leads; counts on the signup screen", async ({ page }) => {
  const { lead, a, b, otherLead } = await cast();
  await clearSignups([a.id, b.id]);
  await withDb((db) => db.query(`update "Subteam" set "calendarToken" = null where id = $1`, [lead.subteam]));
  try {
    await insert(a.id, "2027-02-06", "M", lead.subteam);
    await insert(b.id, "2027-02-06", "M", lead.subteam, { status: "DROPPED", note: "SECRETNOTE" });
    await insert(b.id, "2027-02-06", "E", lead.subteam);

    await signInAsId(page, lead.id);
    await page.goto("/subteam");
    await page.getByTestId("subteam-make-link").getByRole("button").click();
    const url = await page.getByTestId("subteam-calendar-url").inputValue();
    // The same one-tap buttons as My calendar.
    const card = page.getByTestId("subteam-calendar");
    await expect(card.getByTestId("add-to-device")).toHaveAttribute("href", url.replace(/^https?:\/\//, "webcal://"));
    await expect(card.getByTestId("add-to-google")).toHaveAttribute("href", `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(url.replace(/^https?:\/\//, "webcal://"))}`);
    const ctx = await playwrightRequest.newContext();
    const feed = await (await ctx.get(url.replace(/^https?:\/\/[^/]+/, BASE))).text();
    await ctx.dispose();
    expect(feed).toContain("SUMMARY:Fabrication: 1 member\\, 0 mentors");
    expect(feed).toContain(`DESCRIPTION:Members: ${a.name}`);
    expect(feed).toContain(`DESCRIPTION:Members: ${b.name}`); // the evening shift
    for (const secret of ["SECRETNOTE", "SICK", a.email]) expect(feed.includes(secret), secret).toBe(false);

    // CSV export: names, no emails or reasons; only for this subteam's leads.
    const csv = await (await page.request.get(`/subteam/export?subteam=${lead.subteam}`)).text();
    expect(csv.split("\r\n")[0]).toBe("date,start,end,shift,name,role");
    expect(csv).toContain(`2027-02-06,9:00 am,1:00 pm,Saturday morning,${a.name},member`);
    expect(csv).not.toContain(`2027-02-06,9:00 am,1:00 pm,Saturday morning,${b.name}`);
    for (const secret of ["SECRETNOTE", "SICK", a.email]) expect(csv.includes(secret), secret).toBe(false);
    await signInAsId(page, otherLead.id);
    expect((await page.request.get(`/subteam/export?subteam=${lead.subteam}`)).status()).toBe(404);

    // Counts on the signup screen.
    await signInAsId(page, a.id);
    await page.goto("/my-shifts?week=2027-02-01");
    const sat = page.locator('[data-date="2027-02-06"]').getByTestId("shift");
    // One plain number for a member: members of their own subteam.
    await expect(sat.nth(0).getByTestId("shift-count")).toHaveText("1 Fabrication member");
    await expect(sat.nth(2).getByTestId("shift-count")).toHaveText("1 Fabrication member");
    await expect(sat.nth(1).getByTestId("shift-count")).toHaveText("0 Fabrication members");
  } finally {
    await clearSignups([a.id, b.id]);
    await withDb((db) => db.query(`update "Subteam" set "calendarToken" = null where id = $1`, [lead.subteam]));
  }
});

test("Star Chart import and skill gaps, for the Fab lead", async ({ page }) => {
  const { lead, a, b } = await cast();
  await clearSignups([a.id, b.id]);
  try {
    await insert(a.id, "2027-02-06", "M", lead.subteam);
    await signInAsId(page, lead.id);
    await page.goto("/subteam");
    const form = page.getByTestId("star-chart-import");
    await form.locator("textarea").fill(`email,ProtoTRAK,Lathe\nnobody@team1619.test,yes,`);
    await form.getByRole("button", { name: "Import Star Chart CSV" }).click();
    await expect(page.getByRole("dialog")).toContainText("Replace the Star Chart sign-offs?");
    await page.getByRole("dialog").getByRole("button", { name: "Import" }).click();
    await expect(form.getByRole("alert")).toContainText("nobody@team1619.test is not an active roster member");

    await form.locator("textarea").fill(`email,ProtoTRAK,Lathe,Atrump,ENCY,Knee mill,Miltronics\n${a.email},yes,yes,yes,yes,yes,\n${b.email},,,,,,yes`);
    await form.getByRole("button", { name: "Import Star Chart CSV" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Import" }).click();
    await expect(form.getByRole("status")).toContainText("Imported 6 sign-offs for 2 people");
    await page.reload();
    await page.getByTestId("skill-coverage").getByText("Show the shifts").click();
    const gaps = page.getByTestId("skill-gaps");
    await expect(gaps).toContainText("Sat, Feb 6, 2027, 9:00 am · Saturday morning: no Miltronics");
    await expect(gaps).toContainText("Sat, Feb 6, 2027, 12:00 pm · Saturday afternoon: no ProtoTRAK, Lathe, Atrump, ENCY, Knee mill, Miltronics");

    await signInAs(page, "member");
    expect((await page.goto("/subteam"))?.status()).toBe(404);
  } finally {
    await clearSignups([a.id, b.id]);
    await withDb((db) => db.query(`delete from "QualificationGrant"`));
  }
});
