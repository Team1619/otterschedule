import { expect, test, type Page } from "@playwright/test";
import { clearSignups, signInAs, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

// Week of Mon Mar 8, 2027: Tue, Thu and Fri evenings, Saturday and Sunday. Nobody is signed up
// in the seed, so every shift starts short of mentors.
const WEEK = "2027-03-08";
const TUE = "2027-03-09";
const THU = "2027-03-11";

/** The quick sign-in's person, from the login page. */
async function quickPerson(page: Page, quick: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  return page.locator("form", { has: page.getByTestId(`quick-${quick}`) }).locator('input[name="personId"]').inputValue();
}

const shiftOn = async (date: string) =>
  (await withDb((db) => db.query(`select id from "Shift" where "localDate" = $1 order by "startsAt" limit 1`, [date]))).rows[0].id as string;

/** Two other mentors on a shift, so it is not short. */
async function coverWithMentors(shiftId: string, except: string) {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id, m."subteamId" from "Person" p join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
       where p.kind = 'MENTOR' and p.active and not p."isPlanner" and p.id <> $1 order by p."displayName" limit 2`,
      [except],
    );
    for (const r of rows) {
      await db.query(
        `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", status, "updatedAt")
         values (gen_random_uuid()::text, $1, $2, $3, $1, 'PLANNED', now())`,
        [r.id, shiftId, r.subteamId],
      );
    }
    return rows.map((r) => r.id as string);
  });
}

const card = (page: Page, shiftId: string) => page.locator(`[data-testid="coverage-shift-card"][data-shift-id="${shiftId}"]`);
const snackbar = (page: Page) => page.getByRole("status").filter({ hasText: /Signed up for|undone/ });

test("a mentor filters Coverage to shifts that need mentors, signs up for one there, and can undo it", async ({ page }) => {
  const me = await quickPerson(page, "mentor");
  const [tue, thu] = [await shiftOn(TUE), await shiftOn(THU)];
  const others = await coverWithMentors(thu, me);
  await clearSignups([me]);
  try {
    await signInAs(page, "mentor");
    await page.goto(`/coverage?week=${WEEK}`);
    await expect(card(page, thu)).toBeVisible();
    // Thursday has its two mentors: no sign-up offered, and the filter leaves it out.
    await expect(card(page, thu).getByTestId("quick-sign-up")).toHaveCount(0);
    await page.getByTestId("needs-mentors").click();
    await expect(page).toHaveURL(/needs=mentors/);
    await expect(card(page, thu)).toHaveCount(0);
    await expect(card(page, tue)).toBeVisible();
    // The week arrows keep the filter.
    await expect(page.getByRole("link", { name: "Next week" })).toHaveAttribute("href", /needs=mentors/);

    const tueCard = card(page, tue);
    await expect(tueCard.getByTestId("counts")).toContainText("0 mentors");
    await tueCard.getByTestId("quick-sign-up").getByRole("button", { name: "Sign up" }).click();
    await expect(snackbar(page)).toContainText("Signed up for Tue, Mar 9, 6:00 pm");
    // The seats update right away, and the shift now offers Change or drop.
    await expect(tueCard.getByTestId("counts")).toContainText("1 mentors");
    await expect(tueCard.getByTestId("change-shift")).toHaveAttribute("href", `/my-shifts?week=${WEEK}&shift=${tue}#shift-${tue}`);

    // Undo takes it back as if it never happened: no dropped row is left.
    await snackbar(page).getByRole("button", { name: "Undo" }).click();
    await expect(snackbar(page)).toContainText("Sign-up undone.");
    await expect(tueCard.getByTestId("counts")).toContainText("0 mentors");
    await expect(tueCard.getByTestId("quick-sign-up")).toBeVisible();
    const left = await withDb((db) => db.query(`select count(*)::int as n from "Signup" where "personId" = $1`, [me]));
    expect(left.rows[0].n).toBe(0);
  } finally {
    await clearSignups([me, ...others]);
  }
});

test("a member signs up from a shift's page; it then offers Change or drop", async ({ page }) => {
  const me = await quickPerson(page, "member");
  const tue = await shiftOn(TUE);
  await clearSignups([me]);
  try {
    await signInAs(page, "member");
    await page.goto(`/coverage/shift/${tue}`);
    await expect(page.getByTestId("roster-counts")).toContainText("0 members");
    await page.getByRole("button", { name: "Sign up for this shift" }).click();
    await expect(snackbar(page)).toContainText("Signed up for Tue, Mar 9");
    await expect(page.getByTestId("roster-counts")).toContainText("1 members");
    await expect(page.getByTestId("roster")).toBeVisible();
    await page.getByTestId("change-shift").click();
    await expect(page).toHaveURL(new RegExp(`/my-shifts\\?week=${WEEK}&shift=${tue}#shift-${tue}$`));
    await expect(page.locator('[data-focused="true"]')).toHaveAttribute("data-state", "signed-up");
  } finally {
    await clearSignups([me]);
  }
});

test("a mentor signs up for a short shift from Home's Needs attention", async ({ page }) => {
  const me = await quickPerson(page, "mentor");
  await clearSignups([me]);
  try {
    await signInAs(page, "mentor");
    const first = page.getByTestId("home-attention").locator("li").filter({ has: page.getByTestId("quick-sign-up") }).first();
    await expect(first).toBeVisible();
    await first.getByRole("button", { name: "Sign up" }).click();
    await expect(snackbar(page)).toContainText("Signed up for");
    const mine = await withDb((db) => db.query(`select count(*)::int as n from "Signup" where "personId" = $1 and status = 'PLANNED'`, [me]));
    expect(mine.rows[0].n).toBe(1);
  } finally {
    await clearSignups([me]);
  }
});

test("someone who can't sign up sees no sign-up action, nor members on Coverage", async ({ page }) => {
  const tue = await shiftOn(TUE);
  // The quick admin is a volunteer.
  await signInAs(page, "admin");
  await page.goto(`/coverage/shift/${tue}`);
  await expect(page.getByTestId("roster-counts")).toBeVisible();
  await expect(page.getByTestId("quick-sign-up").or(page.getByTestId("change-shift"))).toHaveCount(0);
  await page.goto(`/coverage?week=${WEEK}`);
  await expect(card(page, tue)).toBeVisible();
  await expect(page.getByTestId("quick-sign-up")).toHaveCount(0);

  // A member sees the shift's page action, but not the one-tap sign-up on Coverage's week:
  // that is for mentors, whose signing up fixes a short shift.
  await signInAs(page, "member");
  await page.goto(`/coverage?week=${WEEK}`);
  await expect(card(page, tue)).toBeVisible();
  await expect(page.getByTestId("quick-sign-up")).toHaveCount(0);
});
