import { expect, test } from "@playwright/test";
import { withDb } from "./helpers";

test("a deactivated roster member loses access on the next request and cannot sign in again", async ({ page }) => {
  // Take the person id from the quick-sign-in form itself, so no other test's session is involved.
  await page.goto("/login");
  const personId = await page
    .locator("form", { has: page.getByTestId("quick-mentor") })
    .locator('input[name="personId"]')
    .inputValue();
  await page.getByTestId("quick-mentor").click();
  await expect(page.getByTestId("viewer-name")).toBeVisible();

  try {
    await withDb((db) => db.query(`update "Person" set active = false where id = $1`, [personId]));

    // The existing session no longer opens any page.
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/coverage");
    await expect(page).toHaveURL(/\/login$/);

    // And a fresh sign-in as that person is refused.
    const res = await page.request.post("/api/auth/dev-login", { data: { personId } });
    expect(res.status()).toBe(403);
  } finally {
    await withDb((db) => db.query(`update "Person" set active = true where id = $1`, [personId]));
  }
});

test("sessions store no IP address or browser details", async ({ page }) => {
  await page.goto("/login");
  await page.getByTestId("quick-member").click();
  await expect(page.getByTestId("viewer-name")).toBeVisible();
  const row = await withDb(async (db) => {
    const { rows } = await db.query(
      `select "ipAddress", "userAgent" from session order by "createdAt" desc limit 1`,
    );
    return rows[0];
  });
  expect(row).toEqual({ ipAddress: null, userAgent: null });
});

test("the database refuses the planner flag on anyone who is not a mentor", async () => {
  await withDb(async (db) => {
    for (const kind of ["MEMBER", "VOLUNTEER"]) {
      await expect(
        db.query(`update "Person" set "isPlanner" = true where id = (select id from "Person" where kind = $1 limit 1)`, [
          kind,
        ]),
      ).rejects.toThrow(/Person_planner_must_be_mentor/);
    }
  });
});
