import { expect, test } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

test.afterEach(async () => {
  await withDb((db) => db.query(`delete from "TeamSettings"`));
});

test("the color scheme comes from the team's brand color and follows a saved change", async ({ page }) => {
  await page.goto("/login");
  const primaryContainer = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--md-sys-color-primary-container").trim());
  expect(await primaryContainer()).toBe("#6f94e6"); // TEAM_COLOR in the dev stack: the Fidelity scheme keeps it exactly

  await signInAs(page, "planner");
  await page.goto("/planner/team");
  const form = page.getByTestId("team-form");
  await form.locator('input[name="brandColor"]').fill("#00843d");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("status")).toHaveText("Team settings saved.");
  await page.reload();
  expect(await primaryContainer()).toBe("#00843d");
});

test("the theme choice is kept in a cookie and rendered by the server, with no flash", async ({ page, context }) => {
  await page.goto("/dev/components");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  await page.getByText("Dark", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect((await context.cookies()).find((c) => c.name === "theme")?.value).toBe("dark");

  // A fresh load is dark from the server's first byte.
  const html = await (await page.request.get("/login")).text();
  expect(html).toMatch(/<html[^>]*data-theme="dark"/);

  await page.getByText("Device", { exact: true }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
});

test("the component gallery is a development page only", async ({ request }) => {
  // The dev stack runs with the dev login on, so the gallery is there; production returns 404
  // (same guard as the dev login, covered by its unit tests).
  expect((await request.get("/dev/components")).status()).toBe(200);
});
