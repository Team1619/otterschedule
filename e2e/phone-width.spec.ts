import { expect, test } from "@playwright/test";
import { clearSignups, signInAs, withDb } from "./helpers";

// A phone lays a page out as wide as its widest part, and the bottom bar with it. Wide tables
// must scroll inside their own box, with everything in them, hidden labels included.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("Coverage's wide tables scroll in their own box, so the page and the bottom bar stay phone-wide", async ({ page }) => {
  const { subteam, person } = await withDb(async (db) => {
    const [r] = (
      await db.query(
        `select m."subteamId" as subteam, p.id as person from "SubteamMembership" m join "Person" p on p.id = m."personId"
         where p.kind = 'MEMBER' and p.active and m."isPrimary" order by p.id limit 1`,
      )
    ).rows;
    return r as { subteam: string; person: string };
  });
  await clearSignups([person]);
  try {
    // Every shift of a week, so both tables run well past the screen.
    await withDb((db) =>
      db.query(
        `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", "updatedAt")
         select 'e2e-width-' || s.id, $1, s.id, $2, $1, now() from "Shift" s
         where s.status = 'OPEN' and s."localDate" between '2027-02-01' and '2027-02-07'`,
        [person, subteam],
      ),
    );
    await signInAs(page, "planner");
    for (const [path, table] of [
      [`/coverage/workload?subteam=${subteam}`, "workload-table"],
      [`/coverage/handoffs?week=2027-02-01&subteam=${subteam}`, "handoff-table"],
    ]) {
      await page.goto(path);
      // The table itself is wider than the phone, or this would prove nothing.
      expect(await page.getByTestId(table).evaluate((t) => t.scrollWidth), path).toBeGreaterThan(390);
      const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: window.innerWidth }));
      expect(widths, path).toEqual({ page: 390, screen: 390 });
    }
  } finally {
    await clearSignups([person]);
  }
});
