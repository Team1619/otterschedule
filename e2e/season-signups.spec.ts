import { expect, test, type Page } from "@playwright/test";
import { clearSignups, signInAs, withDb } from "./helpers";

/** An active member with a primary subteam, and an open shift to sign them up for. */
async function memberAndShift() {
  return withDb(async (db) => {
    const [person] = (
      await db.query(
        `select p.id, p."displayName" as name, m."subteamId" as subteam from "Person" p
         join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
         where p.kind = 'MEMBER' and p.active and not p.pending and not p."isPlanner" order by p."displayName" limit 1`,
      )
    ).rows;
    const [shift] = (await db.query(`select id from "Shift" where status = 'OPEN' order by "startsAt" desc limit 1`)).rows;
    return { person: person as { id: string; name: string; subteam: string }, shiftId: shift.id as string };
  });
}

async function signedUpCount(page: Page) {
  const text = await page.getByTestId("season-signups-count").textContent();
  const m = text?.match(/^(\d+) of (\d+) /);
  expect(m, text ?? "").toBeTruthy();
  return { signedUp: Number(m![1]), total: Number(m![2]) };
}

test("People and signups: how many have signed up this season, and who hasn't", async ({ page }) => {
  const { person, shiftId } = await memberAndShift();
  await clearSignups([person.id]);
  try {
    await signInAs(page, "planner");
    await page.goto("/planner/people");
    const card = page.getByTestId("season-signups");
    await expect(card).toContainText(/Members \d+ of \d+ · Mentors \d+ of \d+ · Deadline Dec 31/);
    await expect(card.getByRole("progressbar", { name: "People signed up this season" })).toBeVisible();
    const before = await signedUpCount(page);

    const list = page.getByTestId("season-not-signed-up");
    if (!(await list.evaluate((d) => (d as HTMLDetailsElement).open))) await list.locator("summary").click();
    const row = list.getByRole("link", { name: new RegExp(person.name) });
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute("href", `/planner/people/${person.id}`);
    await expect(card).not.toContainText("@"); // names only, never emails

    // Once they sign up, they leave the list and the count goes up by one.
    await withDb((db) =>
      db.query(
        `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", "updatedAt") values ('e2e-season-signups', $1, $2, $3, $1, now())`,
        [person.id, shiftId, person.subteam],
      ),
    );
    await page.reload();
    expect(await signedUpCount(page)).toEqual({ signedUp: before.signedUp + 1, total: before.total });
    await expect(page.getByTestId("season-signups")).not.toContainText(person.name);

    // The Planner page shows the same count; a search hides the card.
    await page.goto("/planner");
    await expect(page.getByRole("link", { name: /People and signups/ })).toContainText(
      `${before.signedUp + 1} of ${before.total} signed up this season`,
    );
    await page.goto("/planner/people?q=members");
    await expect(page.getByTestId("season-signups")).toHaveCount(0);
  } finally {
    await clearSignups([person.id]);
  }
});
