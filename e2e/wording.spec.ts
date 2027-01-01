import { expect, test } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

test.describe.configure({ timeout: 180_000 });

// Wording: the app never says "student". The only exception is an official
// outside name, the school district's "Non-student contact day".
const ROUTES = [
  "/",
  "/my-shifts?week=2027-02-01",
  "/my-shifts/repeat?from=2027-02-01",
  "/my-shifts/calendar-link",
  "/calendar?view=week&date=2027-02-08",
  "/calendar?view=month&date=2027-02-01",
  "/coverage?week=2027-02-01",
  "/coverage/day?date=2027-02-06",
  "/coverage/workload",
  "/coverage/handoffs?week=2027-02-01",
  "/subteam",
  "/meals",
  "/meals/2027-02-06",
  "/meals/options",
  "/planner",
  "/planner/people",
  "/planner/people?q=students",
  "/planner/roster",
  "/planner/subteams",
  "/planner/special-dates",
  "/planner/templates",
  "/planner/season",
  "/planner/calendar-changes",
  "/settings",
  "/planner/requests",
  "/admin",
  "/admin/team",
  "/admin/notifications",
  "/admin/admins",
  "/admin/sign-in",
  "/admin/signups",
  "/admin/people",
  "/admin/admins?q=a",
];

/** Pages and files whose address holds an id: one member's page, one shift's roster, a subteam's CSV. */
async function idRoutes(): Promise<string[]> {
  return withDb(async (db) => {
    const person = await db.query(`select id from "Person" where kind = 'MEMBER' and active order by "displayName" limit 1`);
    const shift = await db.query(`select id from "Shift" where "localDate" = '2027-02-02' and status = 'OPEN' limit 1`);
    const subteam = await db.query(`select id from "Subteam" order by name limit 1`);
    return [
      `/planner/people/${person.rows[0].id}?week=2027-02-01`,
      `/coverage/shift/${shift.rows[0].id}`,
      `/coverage/person/${person.rows[0].id}`,
      `/subteam/export?subteam=${subteam.rows[0].id}`,
    ];
  });
}

function visibleStudentWords(body: string): string[] {
  const text = body
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/non-student contact day/gi, " ")
    // What the planner typed into the search box is theirs, not the app's wording.
    .replace(/value="students"/gi, " ");
  return text.match(/[^.]{0,40}student[^.]{0,40}/gi) ?? [];
}

// Routes that returned a page to at least one role, so a renamed or broken route cannot
// drop out of this check unnoticed (see the last test).
const opened = new Set<string>();

for (const who of ["member", "member-lead", "mentor", "planner", "meal-coordinator", "admin"]) {
  test(`no page says "student" to a ${who}`, async ({ page }) => {
    await signInAs(page, who);
    for (const route of [...ROUTES, ...(await idRoutes())]) {
      const res = await page.request.get(route, { maxRedirects: 0 });
      if (res.status() !== 200) continue; // pages this role may not open
      opened.add(route.replace(/\/[a-z0-9]{20,}/g, "/<id>").replace(/=[a-z0-9]{20,}/g, "=<id>"));
      expect(visibleStudentWords(await res.text()), `${who} ${route}`).toEqual([]);
    }
  });
}

test("every route in the wording check was opened by someone", async () => {
  const all = [...ROUTES, ...(await idRoutes())].map((r) =>
    r.replace(/\/[a-z0-9]{20,}/g, "/<id>").replace(/=[a-z0-9]{20,}/g, "=<id>"),
  );
  expect(all.filter((r) => !opened.has(r))).toEqual([]);
});

test("the dev login offers Member and Member lead, never Student", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/login");
  await expect(page.getByTestId("quick-member")).toHaveText("Member");
  await expect(page.getByTestId("quick-member-lead")).toHaveText("Member lead");
  expect(visibleStudentWords(await page.content())).toEqual([]);
});

test("People search: a type word lists that type, and \"students\" means members", async ({ page }) => {
  await signInAs(page, "planner");
  const kinds = async (q: string) => {
    await page.goto(`/planner/people?q=${q}`);
    const rows = await page.getByTestId("people").locator("li").allInnerTexts();
    return { count: rows.length, kinds: [...new Set(rows.map((r) => r.trim().split("\n").at(-1)!.split(" · ")[0]))] };
  };
  const members = await kinds("members");
  expect(members).toEqual({ count: 40, kinds: ["Member"] });
  for (const q of ["students", "Student", "STUDENTS", "member"]) expect(await kinds(q), q).toEqual(members);
  expect((await kinds("mentors")).kinds).toEqual(["Mentor"]);
  // Volunteers never sign up: the word is an ordinary search and lists nobody.
  expect((await kinds("volunteers")).count).toBe(0);
  await expect(page.getByText("Nobody matches", { exact: true })).toBeVisible();
});
