import { expect, test } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

test.describe.configure({ timeout: 90_000 });
const HEADER = "name,email,kind,primary_subteam,secondary_subteams,lead_role,planner,meal_coordinator";

test("roster import lists every bad line, and previews before changing anything", async ({ page }) => {
  await signInAs(page, "planner");
  await page.goto("/planner/roster");
  const upload = page.getByTestId("roster-upload");
  await upload.locator("textarea").fill(
    [HEADER, "A Member,a@gmail.com,member,Fabrication,,,,", "B Member,b@team1619.test,member,Fabrication,,,yes,"].join("\n"),
  );
  await upload.getByRole("button", { name: "Preview changes" }).click();
  const errors = page.getByTestId("roster-errors");
  await expect(errors).toContainText("Line 2: a@gmail.com is not a @team1619.test address.");
  await expect(errors).toContainText("Line 3: Only mentors can be planners.");

  // A valid file with only one planner previews the deactivation of everyone else; nothing changes yet.
  const before = await withDb(async (db) => (await db.query(`select count(*)::int as n from "Person" where active`)).rows[0].n as number);
  const me = await withDb(async (db) =>
    (await db.query(`select "displayName" as name, email from "Person" where "isPlanner" order by "displayName" limit 1`)).rows[0],
  );
  await upload.locator("textarea").fill([HEADER, `${me.name},${me.email},mentor,Systems,,,yes,`].join("\n"));
  await upload.getByRole("button", { name: "Preview changes" }).click();
  await expect(page.getByTestId("roster-deactivate")).toContainText(`Not in the file, so deactivated (${before - 1})`);
  // Deactivating most of the roster needs an explicit tick before Apply is enabled.
  await expect(page.getByTestId("confirm-large")).toBeVisible();
  await expect(page.getByTestId("roster-apply").getByRole("button")).toBeDisabled();
  const after = await withDb(async (db) => (await db.query(`select count(*)::int as n from "Person" where active`)).rows[0].n as number);
  expect(after).toBe(before);
});

test("planners set a subteam's Slack channel; bad webhooks are refused; the webhook is never shown back", async ({ page }) => {
  const name = "Strategy";
  await signInAs(page, "planner");
  await page.goto("/planner/subteams");
  const item = page.getByTestId("subteams").locator("li", { hasText: name });
  await item.locator("summary").click();
  const form = page.getByTestId(`subteam-${name}`);
  await form.locator('input[name="slackWebhookUrl"]').fill("https://evil.example/hook");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toContainText("not a Slack incoming webhook");

  try {
    await form.locator('input[name="slackChannel"]').fill("#strategy");
    await form.locator('input[name="slackWebhookUrl"]').fill("https://hooks.slack.com/services/T000/B000/SECRETTOKEN");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByRole("status")).toContainText("Saved");
    await page.reload();
    await expect(page.getByTestId("subteams").locator("li", { hasText: name })).toContainText("#strategy · webhook set");
    const body = await (await page.request.get("/planner/subteams")).text();
    expect(body).not.toContain("SECRETTOKEN");
    const audit = await withDb(async (db) => JSON.stringify((await db.query(`select after from "AuditLog" where "entityType" = 'Subteam' order by "createdAt" desc limit 1`)).rows[0]));
    expect(audit).not.toContain("SECRETTOKEN");
  } finally {
    await withDb((db) =>
      db.query(`update "Subteam" set "slackChannel" = null, "slackWebhookUrl" = null where name = $1`, [name]),
    );
  }
});
