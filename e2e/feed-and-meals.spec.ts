import { expect, request as playwrightRequest, test, type Page } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";

/** Fetches a feed as a calendar app would: no cookies, no sign-in. */
async function fetchFeed(url: string) {
  const ctx = await playwrightRequest.newContext();
  const res = await ctx.get(url.replace(/^https?:\/\/[^/]+/, BASE));
  const out = { status: res.status(), body: await res.text(), type: res.headers()["content-type"] ?? "" };
  await ctx.dispose();
  return out;
}

async function insert(personId: string, date: string, code: string, subteamId: string, extra: { status?: string; reason?: string; note?: string } = {}) {
  await withDb((db) =>
    db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", status, reason, "reasonNote", "updatedAt")
       select gen_random_uuid()::text, $1, s.id, $4, $1, $5, $6, $7, now() from "Shift" s
       where s."localDate" = $2 and s.code = $3`,
      [personId, date, code, subteamId, extra.status ?? "PLANNED", extra.reason ?? null, extra.note ?? null],
    ),
  );
}

async function people() {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id, p."displayName" as name, p.kind, m."subteamId" as subteam, st.name as "subteamName" from "Person" p
       join "SubteamMembership" m on m."personId" = p.id and m."isPrimary" join "Subteam" st on st.id = m."subteamId"
       where p.kind in ('MEMBER','MENTOR') and not p."isPlanner" and m.role = 'NONE' or (p.kind = 'MENTOR' and not p."isPlanner")
       order by p.kind desc, p."displayName"`,
    );
    const members = rows.filter((r) => r.kind === "MEMBER");
    const mentors = rows.filter((r) => r.kind === "MENTOR");
    return { a: members[0], b: members[1], m: mentors[0] };
  });
}

async function makeLink(page: Page): Promise<string> {
  await page.goto("/my-shifts/calendar-link");
  const existing = page.getByTestId("calendar-url");
  if (!(await existing.count())) {
    await page.getByTestId("make-link").getByRole("button").click();
  }
  await expect(page.getByTestId("calendar-url")).toBeVisible();
  return page.getByTestId("calendar-url").inputValue();
}

test("the parent calendar feed shows only the member's own shifts, follows drops, and resets", async ({ page }) => {
  const { a, b } = await people();
  await clearSignups([a.id, b.id]);
  await withDb((db) => db.query(`update "Person" set "calendarToken" = null where id = $1`, [a.id]));
  try {
    await insert(a.id, "2027-02-09", "E", a.subteam);
    await insert(a.id, "2027-02-11", "E", a.subteam, { status: "DROPPED", reason: "SICK", note: "SECRETNOTE" });
    await insert(b.id, "2027-02-16", "E", b.subteam);

    await signInAsId(page, a.id);
    const url = await makeLink(page);
    expect(url).toMatch(/\/cal\/[A-Za-z0-9_-]{43}\.ics$/);

    const feed = await fetchFeed(url);
    expect(feed.status).toBe(200);
    expect(feed.type).toContain("text/calendar");
    expect(feed.body).toContain(`SUMMARY:Team 1619: Weekday evening\\, ${a.subteamName}`);
    expect(feed.body).toContain("DTSTART:20270210T010000Z"); // Tue Feb 9, 6 pm MST
    expect(feed.body).not.toContain("20270212T010000Z"); // the dropped Thursday
    expect(feed.body).not.toContain("20270217T010000Z"); // someone else's shift
    const emails = await withDb(async (db) => (await db.query(`select email from "Person" where id = any($1)`, [[a.id, b.id]])).rows.map((r) => r.email as string));
    for (const secret of ["SECRETNOTE", "SICK", a.name, b.name, ...emails]) expect(feed.body.includes(secret), secret).toBe(false);

    // Dropping the Tuesday removes it on the next refresh.
    await page.goto("/my-shifts?week=2027-02-08");
    const tue = page.locator('[data-date="2027-02-09"]').getByTestId("shift").first();
    await tue.getByTestId("drop").getByRole("button", { name: "Drop" }).click(); // through the deadline: no reason
    await expect(tue).toHaveAttribute("data-state", "open");
    expect((await fetchFeed(url)).body).not.toContain("VEVENT");

    // A new link replaces the old one.
    await page.goto("/my-shifts/calendar-link");
    await page.getByTestId("reset-link").getByRole("button", { name: "Make a new link" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Make a new link" }).click();
    await expect(page.getByTestId("calendar-url")).not.toHaveValue(url);
    const fresh = await page.getByTestId("calendar-url").inputValue();
    expect((await fetchFeed(url)).status).toBe(404);
    expect((await fetchFeed(fresh)).status).toBe(200);

    // A planner can turn it off.
    await signInAs(page, "planner");
    await page.goto(`/planner/people/${a.id}`);
    await page.getByTestId("planner-reset-link").getByRole("button", { name: "Turn off their calendar link" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Turn off" }).click();
    await expect(page.getByTestId("planner-reset-link")).toHaveCount(0);
    expect((await fetchFeed(fresh)).status).toBe(404);

    // Unknown or malformed tokens are a plain 404.
    expect((await fetchFeed(`${BASE}/cal/${"x".repeat(43)}.ics`)).status).toBe(404);
    expect((await fetchFeed(`${BASE}/cal/short.ics`)).status).toBe(404);
  } finally {
    await clearSignups([a.id, b.id]);
    await withDb((db) => db.query(`update "Person" set "calendarToken" = null where id = $1`, [a.id]));
  }
});

test("a mentor makes their own calendar link: Google and webcal buttons carry it, and the feed has only their shifts", async ({ page }) => {
  const { a, m } = await people();
  await clearSignups([a.id, m.id]);
  await withDb((db) => db.query(`update "Person" set "calendarToken" = null where id = $1`, [m.id]));
  try {
    await insert(m.id, "2027-02-09", "E", m.subteam);
    await insert(m.id, "2027-02-11", "E", m.subteam, { status: "DROPPED", reason: "CONFLICT", note: "SECRETNOTE" });
    await insert(a.id, "2027-02-16", "E", a.subteam);

    await signInAsId(page, m.id);
    await page.goto("/");
    await page.getByTestId("my-calendar-link").click();
    await expect(page.getByRole("heading", { name: "My calendar" })).toBeVisible();
    await expect(page.getByTestId("parents-note")).toHaveCount(0); // that note is for members
    const url = await makeLink(page);
    expect(url).toMatch(/^https?:\/\/[^/]+\/cal\/[A-Za-z0-9_-]{43}\.ics$/);
    const webcal = url.replace(/^https?:\/\//, "webcal://");
    await expect(page.getByTestId("add-to-device")).toHaveAttribute("href", webcal);
    await expect(page.getByTestId("add-to-google")).toHaveAttribute("href", `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(url.replace(/^https?:\/\//, "webcal://"))}`);
    await expect(page.getByTestId("add-to-google")).toHaveAttribute("target", "_blank");

    const feed = await fetchFeed(url);
    expect(feed.status).toBe(200);
    expect(feed.body).toContain(`SUMMARY:Team 1619: Weekday evening\\, ${m.subteamName}`);
    expect(feed.body).toContain("NAME:Team 1619 shifts\r\n");
    expect(feed.body).toContain("X-WR-CALNAME:Team 1619 shifts\r\n");
    expect(feed.body).toContain("DTSTART:20270210T010000Z"); // their Tuesday
    expect(feed.body).not.toContain("20270212T010000Z"); // dropped
    expect(feed.body).not.toContain("20270217T010000Z"); // a member's shift
    for (const secret of ["SECRETNOTE", "CONFLICT", m.name, a.name]) expect(feed.body.includes(secret), secret).toBe(false);
  } finally {
    await clearSignups([a.id, m.id]);
    await withDb((db) => db.query(`update "Person" set "calendarToken" = null where id = $1`, [m.id]));
  }
});

test("a member's calendar page says they can share it with parents; a volunteer has none", async ({ page }) => {
  await signInAs(page, "member");
  await page.goto("/my-shifts/calendar-link");
  await expect(page.getByTestId("parents-note")).toContainText("share this link with your parents");

  await signInAs(page, "admin"); // the quick admin is a volunteer
  await expect(page.getByTestId("my-calendar-link")).toHaveCount(0);
  const res = await page.goto("/my-shifts/calendar-link");
  expect(res?.status()).toBe(404);
});

test("meal headcounts: right counts for the coordinator, no names anywhere in the page, not for members", async ({ page }) => {
  const { a, b, m } = await people();
  await clearSignups([a.id, b.id, m.id]);
  try {
    // Sat Feb 6: a on morning and afternoon (one lunch), b afternoon and evening, mentor m in the morning.
    await insert(a.id, "2027-02-06", "M", a.subteam);
    await insert(a.id, "2027-02-06", "A", a.subteam);
    await insert(b.id, "2027-02-06", "A", b.subteam);
    await insert(b.id, "2027-02-06", "E", b.subteam);
    await insert(m.id, "2027-02-06", "M", m.subteam);

    await signInAs(page, "meal-coordinator");
    await page.goto("/meals?week=2027-02-01");
    const lunch = page.locator('[data-testid="meal-row"][data-date="2027-02-06"][data-meal="LUNCH"]');
    const dinner = page.locator('[data-testid="meal-row"][data-date="2027-02-06"][data-meal="DINNER"]');
    await expect(lunch.getByTestId("meal-total")).toHaveText("3");
    await expect(lunch).toContainText("2 members, 1 mentor");
    await expect(dinner.getByTestId("meal-total")).toHaveText("1");

    const body = await (await page.request.get("/meals?week=2027-02-01")).text();
    for (const name of [a.name, b.name, m.name]) expect(body.includes(name), name).toBe(false);

    await signInAs(page, "member");
    expect((await page.goto("/meals"))?.status()).toBe(404);
  } finally {
    await clearSignups([a.id, b.id, m.id]);
  }
});
