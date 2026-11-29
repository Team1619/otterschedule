import { expect, test } from "@playwright/test";
import { clearSignups, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 90_000 });

/** A member without a lead role, their primary subteam, and a mentor. */
async function people() {
  return withDb(async (db) => {
    const member = (
      await db.query(
        `select p.id, m."subteamId" from "Person" p join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
         where p.kind = 'MEMBER' and m.role = 'NONE' order by p."displayName" limit 1`,
      )
    ).rows[0] as { id: string; subteamId: string };
    const mentor = (
      await db.query(
        `select p.id, m."subteamId" from "Person" p join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
         where p.kind = 'MENTOR' order by p."displayName" limit 1`,
      )
    ).rows[0] as { id: string; subteamId: string };
    return { member, mentor };
  });
}

async function signUp(personId: string, subteamId: string, date: string, code: string) {
  await withDb((db) =>
    db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", status, "updatedAt")
       select gen_random_uuid()::text, $1, s.id, $2, $1, 'PLANNED', now() from "Shift" s
       where s."localDate" = $3 and s.code = $4::"ShiftCode" and s.type = 'WORK_SHIFT' limit 1`,
      [personId, subteamId, date, code],
    ),
  );
}

test("the season map shows the whole season and only the viewer's own shifts", async ({ page }) => {
  const { member, mentor } = await people();
  await clearSignups([member.id, mentor.id]);
  try {
    await signUp(member.id, member.subteamId, "2027-01-09", "M"); // kickoff, morning
    await signUp(member.id, member.subteamId, "2027-02-02", "E"); // a Tuesday evening
    await signUp(mentor.id, mentor.subteamId, "2027-02-04", "E"); // someone else's shift

    await signInAsId(page, member.id);
    await page.goto("/calendar");
    const map = page.getByTestId("season-map");
    await expect(map.getByTestId("map-subtitle")).toHaveText("Jan 9 – May 4, 2027 · Signup deadline Dec 31");

    // One row per week, Jan 4 to May 3, seven days each.
    const weeks = map.getByTestId("map-week");
    await expect(weeks).toHaveCount(18);
    await expect(weeks.first()).toHaveAttribute("data-week", "2027-01-04");
    await expect(weeks.last()).toHaveAttribute("data-week", "2027-05-03");
    await expect(weeks.first().getByTestId("map-day")).toHaveCount(7);

    // Only the viewer's own zones are filled.
    const day = (d: string) => map.locator(`[data-testid="map-day"][data-day="${d}"]`);
    const filled = (d: string) => day(d).locator('[data-testid="map-zone"][data-filled="true"]');
    await expect(filled("2027-01-09")).toHaveCount(1);
    await expect(filled("2027-01-09")).toHaveAttribute("data-zone", "M");
    await expect(filled("2027-02-02")).toHaveAttribute("data-zone", "E");
    await expect(filled("2027-02-04")).toHaveCount(0);
    await expect(map.locator('[data-filled="true"]')).toHaveCount(2);

    // The season's shape.
    await expect(day("2027-01-08")).toHaveAttribute("data-kind", "OUTSIDE");
    await expect(day("2027-01-18")).toHaveAttribute("data-kind", "FULL_DAY"); // MLK Day
    await expect(day("2027-03-17")).toHaveAttribute("data-kind", "FULL_DAY"); // spring break
    await expect(day("2027-01-13")).toHaveAttribute("data-kind", "NO_MEETING"); // a Wednesday
    await expect(day("2027-03-04")).toHaveAttribute("data-kind", "COMPETITION");
    await expect(day("2027-05-05")).toHaveAttribute("data-kind", "OUTSIDE");
    const bands = map.getByTestId("map-band");
    for (const name of ["Lake Superior Regional", "Denver Regional", "World Championship"]) {
      await expect(bands.filter({ hasText: name }).first()).toBeVisible();
    }
    await expect(map.getByTestId("map-note")).toHaveText(["▲ Kickoff", "▲ Last meeting"]);
    await expect(map.getByTestId("map-legend")).toContainText("Signed up");

    // No coverage on the map.
    await expect(map).not.toContainText(/mentors?\b|members?\b|at HQ/i);

    // Tapping a week moves the week view below.
    await weeks.filter({ has: page.locator('[data-day="2027-02-02"]') }).click();
    await expect(page).toHaveURL(/view=week&date=2027-02-01/);
    await expect(page.getByTestId("calendar-title")).toHaveText("Week of Feb 1");
    await expect(map.locator('[data-week="2027-02-01"]')).toHaveAttribute("aria-current", "true");
    await expect(page.getByTestId("calendar-title")).toBeInViewport();
    await expect(map.getByRole("link", { name: "Week of Feb 1: 1 shift", exact: true })).toBeVisible();
    await expect(map.getByRole("link", { name: "Week of Mar 1: 0 shifts, Lake Superior Regional", exact: true })).toBeVisible();
    await expect(map.getByRole("link", { name: "Week of Jan 4: 1 shift, Kickoff", exact: true })).toBeVisible();

    // The team calendar's own links stay on the team calendar, below the map.
    await page.getByRole("link", { name: "Next →" }).click();
    await expect(page.getByTestId("calendar-title")).toHaveText("Week of Feb 8");
    await expect(page.getByTestId("calendar-title")).toBeInViewport();

    // The mentor sees their own shift, not the member's.
    await signInAsId(page, mentor.id);
    await page.goto("/calendar");
    await expect(page.getByTestId("season-map").locator('[data-filled="true"]')).toHaveCount(1);
    await expect(
      page.locator('[data-testid="map-day"][data-day="2027-02-04"] [data-filled="true"]'),
    ).toHaveAttribute("data-zone", "E");
  } finally {
    await clearSignups([member.id, mentor.id]);
  }
});
