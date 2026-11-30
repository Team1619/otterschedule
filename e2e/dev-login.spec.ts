import { expect, test, type Page } from "@playwright/test";

async function signInAs(page: Page, quick: string) {
  await page.goto("/login");
  await page.getByTestId(`quick-${quick}`).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByTestId("viewer-name")).toBeVisible();
}

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });

test("health check reports the database up", async ({ request }) => {
  const res = await request.get("/healthz");
  expect(res.ok()).toBe(true);
  expect(await res.json()).toEqual({ ok: true, db: "up" });
});

test("signed-out visitors are sent to the login page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/planner");
  await expect(page).toHaveURL(/\/login$/);
});

test("member signs in, sees who is signed up, and cannot reach planner pages", async ({ page }) => {
  await signInAs(page, "member");
  await expect(page.getByTestId("viewer-name")).toContainText("Member");
  await expect(nav(page).getByRole("link", { name: "Sign up" })).toBeVisible();
  await expect(nav(page).getByRole("link", { name: "Coverage" })).toBeVisible();
  await expect(nav(page).getByRole("link", { name: "Planner" })).toHaveCount(0);
  for (const path of ["/planner", "/meals"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
  }
});

test("member lead sees coverage but gets no planner rights", async ({ page }) => {
  await signInAs(page, "member-lead");
  await expect(page.getByTestId("viewer-name")).toContainText("Lead"); // the account button names lead roles
  await expect(nav(page).getByRole("link", { name: "Coverage" })).toBeVisible();
  expect((await page.goto("/planner"))?.status()).toBe(404);
});

test("mentor signs in and sees coverage", async ({ page }) => {
  await signInAs(page, "mentor");
  await expect(page.getByTestId("viewer-name")).toContainText("Mentor");
  await expect(nav(page).getByRole("link", { name: "Coverage" })).toBeVisible();
  expect((await page.goto("/planner"))?.status()).toBe(404);
});

test("planner signs in and reaches planner pages", async ({ page }) => {
  await signInAs(page, "planner");
  await expect(page.getByTestId("viewer-name")).toContainText("Planner");
  await nav(page).getByRole("link", { name: "Planner" }).click();
  await expect(page.getByRole("heading", { name: "Planner" })).toBeVisible();
});

test("meal coordinator sees only meals, and cannot sign up", async ({ page }) => {
  await signInAs(page, "meal-coordinator");
  await expect(page.getByTestId("viewer-name")).toContainText("Volunteer");
  await expect(nav(page).getByRole("link")).toHaveText(["Home", "Meals"]);
  expect((await page.goto("/my-shifts"))?.status()).toBe(404);
});

test("sign out, from the account menu, returns to the login page", async ({ page }) => {
  await signInAs(page, "member");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeHidden(); // inside the closed menu
  await page.getByRole("button", { name: /^Account: / }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeHidden();
  await page.getByRole("button", { name: /^Account: / }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});
