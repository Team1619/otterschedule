import { expect, test } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

const ADMIN_PAGES = ["/admin", "/admin/team", "/admin/notifications", "/admin/admins"];

test.afterEach(async () => {
  await withDb(async (db) => {
    await db.query(`delete from "AppSettings"`);
    // Only the fake admin keeps admin rights.
    await db.query(`update "Person" set "isAdmin" = (email = 'rowan.serverly@team1619.test')`);
  });
});

test("only admins open the admin pages; planners and everyone else get a 404", async ({ page }) => {
  test.setTimeout(120_000);
  for (const who of ["member", "member-lead", "mentor", "planner", "meal-coordinator"]) {
    await signInAs(page, who);
    for (const path of ADMIN_PAGES) expect((await page.goto(path))?.status(), `${who} ${path}`).toBe(404);
  }
});

test("an admin who is a volunteer sees and does everything, but signs up for nothing", async ({ page }) => {
  await signInAs(page, "admin");
  await expect(page.getByTestId("viewer-name")).toContainText("Volunteer · Admin");
  const nav = page.getByRole("navigation", { name: "Main" }).first();
  // At phone width the bar holds five: four destinations, then More with the rest.
  await expect(nav.getByRole("link")).toHaveText(["Home", "Calendar", "Coverage", "Planner"]);
  await nav.getByRole("button", { name: "More" }).click();
  const sheet = page.getByRole("dialog", { name: "More destinations" });
  await expect(sheet.getByRole("link")).toHaveText(["My subteam", "Meals", "Admin"]);
  await sheet.getByRole("link", { name: "Meals" }).click();
  await expect(page).toHaveURL(/\/meals$/);
  await expect(sheet).toBeHidden();
  await expect(nav.getByRole("button", { name: "More" })).toBeVisible();
  for (const path of ["/coverage", "/planner", "/planner/people", "/planner/requests", "/meals", "/subteam", "/calendar"]) {
    expect((await page.goto(path))?.status(), path).toBe(200);
  }
  expect((await page.goto("/my-shifts"))?.status()).toBe(404);
  // Emails, which only planners and admins see.
  await page.goto("/planner/people?q=members");
  await page.getByTestId("people").getByRole("link").first().click();
  await expect(page.getByText(/@team1619\.test/)).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByRole("link", { name: /^Team Team 1619/ })).toHaveAttribute("href", "/admin/team");
});

test("an admin saves the planners' webhook (write-only) and turns reminders off", async ({ page }) => {
  await signInAs(page, "admin");
  await page.goto("/admin/notifications");
  const form = page.getByTestId("notifications-form");
  await form.getByLabel("Planners' Slack webhook").fill("https://example.org/not-slack");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toContainText("not a Slack incoming webhook");

  await form.getByLabel("Planners' Slack webhook").fill("https://hooks.slack.com/services/T000/B000/FAKE");
  await form.getByRole("switch").uncheck();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("status")).toHaveText("Notification settings saved.");
  const row = (await withDb((db) => db.query(`select "plannersWebhook", "remindersEnabled" from "AppSettings"`))).rows[0];
  expect(row).toEqual({ plannersWebhook: "https://hooks.slack.com/services/T000/B000/FAKE", remindersEnabled: false });

  await page.reload();
  await expect(page.getByLabel("Planners' Slack webhook")).toHaveValue(""); // never shown again
  await expect(page.getByText("A webhook is set. Leave blank to keep it.")).toBeVisible();
  await expect(page.getByRole("switch")).not.toBeChecked();
  const audit = await withDb((db) => db.query(`select "after"::text from "AuditLog" where "entityType" = 'AppSettings' order by "createdAt" desc limit 1`));
  expect(audit.rows[0].after).not.toContain("hooks.slack.com");
});

test("an admin makes a mentor an admin, then removes them; nobody removes themselves", async ({ page }) => {
  const mentor = (await withDb((db) => db.query(`select "displayName" from "Person" where kind = 'MENTOR' and not "isPlanner" order by "displayName" limit 1`))).rows[0]
    .displayName as string;
  await signInAs(page, "admin");
  await page.goto(`/admin/admins?q=${encodeURIComponent(mentor)}`);
  const row = page.getByTestId("admin-candidates").getByRole("listitem").filter({ hasText: mentor });
  await row.getByRole("button", { name: "Make admin" }).click();
  const admins = page.getByTestId("admins");
  await expect(admins.getByRole("listitem").filter({ hasText: mentor })).toContainText("Mentor");
  await expect(page.getByTestId("admin-candidates").getByRole("listitem").filter({ hasText: mentor })).toHaveCount(0);

  await page.goto("/admin/admins");
  await expect(admins.getByRole("listitem").filter({ hasText: "Rowan Serverly" })).toContainText("you");
  await expect(admins.getByRole("listitem").filter({ hasText: "Rowan Serverly" }).getByRole("button")).toHaveCount(0);

  const theirs = admins.getByRole("listitem").filter({ hasText: mentor });
  await theirs.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(admins.getByRole("listitem").filter({ hasText: mentor })).toHaveCount(0);
  const rows = (await withDb((db) => db.query(`select action from "AuditLog" where action like 'admin-%' order by "createdAt"`))).rows.map((r) => r.action);
  expect(rows.slice(-2)).toEqual(["admin-grant", "admin-revoke"]);
});
