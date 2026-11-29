import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signInAs, signInAsId, withDb } from "./helpers";

// First sign-in for someone already on the roster, and asking for a role later in Settings.
async function rosterMember() {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id, p."rosterName" as roster, p.email from "Person" p join "SubteamMembership" m on m."personId" = p.id
        where p.kind = 'MEMBER' and p.active and m.role = 'NONE' and m."isPrimary" group by p.id order by p.id limit 1 offset 11`,
    );
    return rows[0] as { id: string; roster: string; email: string };
  });
}

async function reset(id: string, roster: string) {
  await withDb(async (db) => {
    await db.query(
      `update "Person" set onboarded = true, "displayName" = $2, "nameChosen" = false, pronouns = null, "requestedKind" = null, kind = 'MEMBER' where id = $1`,
      [id, roster],
    );
    await db.query(`update "SubteamMembership" set "requestedRole" = null where "personId" = $1`, [id]);
  });
}

test("on first sign-in a roster member sets themselves up; asking to be a mentor waits for a planner", async ({ page }) => {
  const p = await rosterMember();
  await withDb((db) => db.query(`update "Person" set onboarded = false where id = $1`, [p.id]));
  try {
    await signInAsId(page, p.id, { onboarded: false });
    await page.goto("/my-shifts");
    await expect(page).toHaveURL(/\/welcome$/);
    await page.waitForLoadState("networkidle");
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);

    const form = page.getByTestId("onboarding");
    await expect(form.getByLabel("Primary subteam (members and mentors)")).not.toHaveValue(""); // from the roster
    await form.getByLabel("Name").fill("Sam Example");
    await form.getByLabel("Pronouns (optional)").fill("they/them");
    await form.getByText("Mentor (an approved adult mentor", { exact: false }).click();
    await form.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL("http://localhost:3000/");
    await expect(page.getByTestId("viewer-name")).toContainText("Sam Example");

    // Still a member until a planner approves.
    const row = (await withDb((db) => db.query(`select kind, "requestedKind", onboarded, pronouns from "Person" where id = $1`, [p.id]))).rows[0];
    expect(row).toEqual({ kind: "MEMBER", requestedKind: "MENTOR", onboarded: true, pronouns: "they/them" });

    await signInAs(page, "planner");
    await page.goto("/planner/requests");
    const card = page.getByTestId(`asking-${p.email}`);
    await expect(card.getByTestId("decide-kind")).toContainText("Asks to be a mentor");
    await card.getByTestId("decide-kind").getByRole("button", { name: "Decline" }).click();
    await expect(page.getByTestId(`asking-${p.email}`)).toHaveCount(0);
    expect((await withDb((db) => db.query(`select kind, "requestedKind" from "Person" where id = $1`, [p.id]))).rows[0]).toEqual({ kind: "MEMBER", requestedKind: null });
  } finally {
    await reset(p.id, p.roster);
  }
});

test("in Settings a member asks to be their subteam's lead, withdraws, asks again, and a planner approves", async ({ page }) => {
  const p = await rosterMember();
  try {
    await signInAsId(page, p.id);
    await page.goto("/settings");
    const role = page.getByTestId("settings-role");
    await role.getByLabel("Lead role on your primary subteam").selectOption("LEAD");
    await role.getByRole("button", { name: "Ask for this role" }).click();
    await expect(role.getByTestId("role-asked")).toContainText("be lead");
    await role.getByRole("button", { name: "Withdraw" }).click();
    await expect(role.getByTestId("role-asked")).toHaveCount(0);

    // Nobody can ask to be a planner or an admin: the form has no such choice.
    await expect(role.locator("option", { hasText: /planner|admin/i })).toHaveCount(0);

    await role.getByLabel("Lead role on your primary subteam").selectOption("LEAD");
    await role.getByRole("button", { name: "Ask for this role" }).click();
    await expect(role.getByTestId("role-asked")).toBeVisible();

    await signInAs(page, "admin"); // admins handle requests too
    await page.goto("/planner/requests");
    const card = page.getByTestId(`asking-${p.email}`);
    await card.getByTestId("decide-lead").getByRole("button", { name: "Approve" }).click();
    await expect(page.getByTestId(`asking-${p.email}`)).toHaveCount(0);
    const m = (await withDb((db) => db.query(`select role, "requestedRole" from "SubteamMembership" where "personId" = $1 and "isPrimary"`, [p.id]))).rows[0];
    expect(m).toEqual({ role: "LEAD", requestedRole: null });
  } finally {
    await withDb((db) => db.query(`update "SubteamMembership" set role = 'NONE' where "personId" = $1`, [p.id]));
    await reset(p.id, p.roster);
  }
});
