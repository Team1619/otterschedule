import { expect, test } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 150_000 });

// Member targets per shift and the cap. Fabrication is a core subteam
// (2, 4, 5, 7). These tests lower its cap to 2 so a few fake members reach it, then put it back.
const TUE = "2027-02-16";

async function fab() {
  return withDb(async (db) => {
    const { rows: [subteam] } = await db.query(`select id from "Subteam" where name = 'Fabrication'`);
    const { rows: people } = await db.query(
      `select p.id, p."displayName" as name, m.role from "Person" p join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
       where p.kind = 'MEMBER' and m."subteamId" = $1 order by (m.role = 'NONE') desc, p."displayName"`,
      [subteam.id],
    );
    const { rows: [shift] } = await db.query(`select id from "Shift" where "localDate" = $1`, [TUE]);
    return { subteam: subteam.id as string, tester: people[0], others: people.slice(1, 3), shift: shift.id as string };
  });
}

const setTargets = (subteam: string, t: [number, number, number, number]) =>
  withDb((db) =>
    db.query(`update "Subteam" set "memberMin" = $2, "memberGoal" = $3, "memberOptimal" = $4, "memberCap" = $5 where id = $1`, [subteam, ...t]),
  );

const insert = (personId: string, shiftId: string, subteamId: string) =>
  withDb((db) =>
    db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", status, "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $3, $1, 'PLANNED', now())`,
      [personId, shiftId, subteamId],
    ),
  );

test("a member sees At cap, is warned, and can sign up anyway; Repeat weekly lists the date as over the cap", async ({ page }) => {
  const f = await fab();
  const everyone = [f.tester.id, ...f.others.map((o: { id: string }) => o.id)];
  await clearSignups(everyone);
  await setTargets(f.subteam, [1, 1, 2, 2]);
  try {
    for (const o of f.others) await insert(o.id, f.shift, f.subteam);
    await signInAsId(page, f.tester.id);
    await page.goto(`/my-shifts?week=${TUE}`);
    const tue = page.locator(`[data-date="${TUE}"]`).getByTestId("shift").first();
    await expect(tue.getByTestId("at-cap")).toHaveText("At cap");
    await expect(page.locator(`[data-date="2027-02-18"]`).getByTestId("at-cap")).toHaveCount(0);

    await tue.getByTestId("sign-up").getByRole("button", { name: "Sign up" }).click();
    const dialog = tue.getByRole("alertdialog");
    await expect(dialog).toContainText("This shift is at the cap");
    await expect(dialog).toContainText("Fabrication already has 2 members on this shift.");
    await dialog.getByRole("button", { name: "Sign up anyway" }).click();
    await expect(tue).toHaveAttribute("data-state", "signed-up");

    // Repeat weekly adds capped dates anyway and lists them.
    await page.goto(`/my-shifts/repeat?from=2027-02-15`);
    await page.getByTestId("repeat-pick").getByLabel("Thu · Weekday evening").check();
    await insert(f.others[0].id, (await withDb((db) => db.query(`select id from "Shift" where "localDate" = '2027-02-18'`))).rows[0].id, f.subteam);
    await insert(f.others[1].id, (await withDb((db) => db.query(`select id from "Shift" where "localDate" = '2027-02-18'`))).rows[0].id, f.subteam);
    await page.getByTestId("repeat-pick").getByRole("button", { name: "Preview" }).click();
    await expect(page.getByTestId("over-cap")).toContainText("Over a subteam's cap (1): added anyway");
    await page.getByTestId("over-cap").locator("summary").click();
    await expect(page.getByTestId("over-cap")).toContainText("Thu, Feb 18, 2027: Fabrication already has 2 members");
  } finally {
    await clearSignups(everyone);
    await setTargets(f.subteam, [2, 4, 5, 7]);
  }
});

test("Coverage colours the core subteams' member counts and lists Member gaps, for everyone", async ({ page }) => {
  const f = await fab();
  const everyone = [f.tester.id, ...f.others.map((o: { id: string }) => o.id)];
  await clearSignups(everyone);
  try {
    await insert(f.tester.id, f.shift, f.subteam);
    await insert(f.others[0].id, f.shift, f.subteam);
    await signInAs(page, "member");
    await page.goto(`/coverage?week=${TUE}`);
    const shift = page.locator(`[data-testid="coverage-shift"][href="/coverage/shift/${f.shift}"]`);
    await expect(shift.locator('[data-testid="target-count"][data-subteam="Fabrication"]')).toHaveAttribute("data-level", "PLAIN"); // 2 = minimum
    await expect(shift.locator('[data-testid="target-count"][data-subteam="Robot Software"]')).toHaveAttribute("data-level", "BELOW_MIN");
    await expect(shift.locator('[data-testid="target-count"][data-subteam="Strategy"]')).toHaveCount(0); // no targets
    await expect(shift.getByTestId("target-count")).toHaveCount(4);

    await page.getByTestId("member-gaps").locator("summary").first().click();
    const fabGaps = page.locator('[data-testid="member-gap-subteam"][data-subteam="Fabrication"]');
    await fabGaps.locator("details > summary").first().click();
    await expect(fabGaps.locator('[data-week="2027-02-15"]')).not.toContainText("Tue 16, 6:00 pm");
    const swGaps = page.locator('[data-testid="member-gap-subteam"][data-subteam="Robot Software"]');
    await swGaps.locator("details > summary").first().click();
    await expect(swGaps.locator('[data-week="2027-02-15"]')).toContainText("Tue 16, 6:00 pm");

    // Filtered to one subteam, only its count shows.
    await page.goto(`/coverage?week=${TUE}&subteam=${f.subteam}`);
    await expect(shift.getByTestId("target-count")).toHaveCount(1);
  } finally {
    await clearSignups(everyone);
  }
});

test("planners edit the core subteams' targets only, in order", async ({ page }) => {
  await signInAs(page, "planner");
  await page.goto("/planner/subteams");
  const list = page.getByTestId("subteams");
  await expect(list.locator("li", { hasText: "Fabrication" }).getByTestId("targets-summary")).toHaveText(
    "Members per shift: minimum 2 · goal 4 · optimal 5 · cap 7",
  );
  await expect(list.locator("li", { hasText: "Strategy" }).getByTestId("targets-summary")).toHaveCount(0);
  await expect(page.getByTestId("targets-Strategy")).toHaveCount(0);
  await expect(page.getByTestId("targets-Robot Software")).toHaveCount(1);

  const fabItem = list.locator("li", { hasText: "Fabrication" });
  await fabItem.locator("summary").click();
  const form = page.getByTestId("targets-Fabrication");
  await form.locator('input[name="memberGoal"]').fill("1");
  await form.getByRole("button", { name: "Save targets" }).click();
  await expect(form.getByRole("alert")).toContainText("minimum ≤ goal ≤ optimal ≤ cap");
  try {
    await form.locator('input[name="memberGoal"]').fill("3");
    await form.locator('input[name="memberCap"]').fill("8");
    await form.getByRole("button", { name: "Save targets" }).click();
    await expect(form.getByRole("status")).toHaveText("Saved.");
    await page.reload();
    await expect(list.locator("li", { hasText: "Fabrication" }).getByTestId("targets-summary")).toHaveText(
      "Members per shift: minimum 2 · goal 3 · optimal 5 · cap 8",
    );
  } finally {
    const { subteam } = await fab();
    await setTargets(subteam, [2, 4, 5, 7]);
  }
});
