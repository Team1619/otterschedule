import { expect, type Page } from "@playwright/test";
import { Client } from "pg";

// The compose database, published on localhost:5433 (fake data only).
const DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgresql://otterschedule:otterschedule-dev@localhost:5433/otterschedule";

export async function withDb<T>(fn: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    return await fn(db);
  } finally {
    await db.end();
  }
}

/**
 * Signs in as one of the login page's quick picks ("member", "planner", ...). Reads that
 * person's id from the login page, then signs in through the dev-login endpoint, so no test
 * navigates while a post-sign-in redirect is still in flight. The login screen's own buttons
 * are exercised in dev-login.spec.ts.
 */
export async function signInAs(page: Page, quick: string) {
  await page.context().clearCookies(); // sign out whoever was signed in
  await page.goto("/login");
  const personId = await page
    .locator("form", { has: page.getByTestId(`quick-${quick}`) })
    .locator('input[name="personId"]')
    .inputValue();
  const res = await page.request.post("/api/auth/dev-login", { data: { personId } });
  expect(res.ok()).toBe(true);
  await page.goto("/");
  await expect(page.getByTestId("viewer-name")).toBeVisible();
}

/** Applies pending calendar changes as a planner (page must be signed in as one). */
export async function applyChanges(page: Page) {
  await page.goto("/planner/calendar-changes");
  const apply = page.getByTestId("apply-changes");
  if (await apply.count()) await apply.getByRole("button").click();
  // Once applied, the page re-renders as up to date.
  await expect(page.getByTestId("no-changes")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("no-changes")).toBeVisible();
}

/** Signs in as a specific roster person (dev login), by id. */
export async function signInAsId(page: Page, personId: string, { onboarded = true } = {}) {
  await page.context().clearCookies();
  await page.goto("/login");
  const res = await page.request.post("/api/auth/dev-login", { data: { personId } });
  expect(res.ok()).toBe(true);
  await page.goto("/");
  // Someone who has not onboarded yet lands on /welcome, which has no top bar.
  if (onboarded) await expect(page.getByTestId("viewer-name")).toBeVisible();
  else await expect(page).toHaveURL(/\/welcome$/);
}

/** Removes every signup of these fake people. Test cleanup only. */
export async function clearSignups(personIds: string[]) {
  await withDb(async (db) => {
    await db.query(`delete from "Signup" where "personId" = any($1)`, [personIds]);
  });
}
