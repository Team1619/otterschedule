import { expect, test } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

// Planners and admins manage subteams; admins manage everything about a person. Fake data only.

test.afterEach(async () => {
  await withDb(async (db) => {
    await db.query(`delete from "Subteam" where name in ('Pit Crew', 'Pit Crew Two', 'Archive Me')`);
  });
});

test("a planner adds a subteam, renames it, gives it member targets, and deletes it while unused", async ({ page }) => {
  await signInAs(page, "planner");
  await page.goto("/planner/subteams");
  const add = page.getByTestId("add-subteam");
  await add.getByLabel("New subteam").fill("Pit Crew");
  await add.getByRole("button", { name: "Add subteam" }).click();
  await expect(add.getByRole("status")).toHaveText("Pit Crew added.");
  await add.getByLabel("New subteam").fill("Fabrication");
  await add.getByRole("button", { name: "Add subteam" }).click();
  await expect(add.getByRole("alert")).toContainText("There is already a subteam called Fabrication");

  const item = page.getByTestId("subteams").locator("li", { hasText: "Pit Crew" });
  await item.locator("summary").click();
  const rename = page.getByTestId("rename-Pit Crew");
  await rename.getByLabel("Name").fill("Pit Crew Two");
  await rename.getByRole("button", { name: "Rename" }).click();
  await expect(page.getByTestId("rename-Pit Crew Two")).toBeAttached();

  await page.reload();
  const renamed = page.getByTestId("subteams").locator("li", { hasText: "Pit Crew Two" });
  await renamed.locator("summary").click();
  const targets = page.getByTestId("add-targets-Pit Crew Two");
  for (const [label, v] of [["Minimum", "1"], ["Goal", "2"], ["Optimal", "3"], ["Cap", "4"]]) await targets.getByLabel(label).fill(v);
  await targets.getByRole("button", { name: "Add member targets" }).click();
  // Once it has targets, the "add" form gives way to the usual one.
  await expect(page.getByTestId("targets-Pit Crew Two")).toBeAttached();
  await page.reload();
  await expect(page.getByTestId("subteams").locator("li", { hasText: "Pit Crew Two" }).getByTestId("targets-summary")).toHaveText(
    "Members per shift: minimum 1 · goal 2 · optimal 3 · cap 4",
  );

  await page.getByTestId("subteams").locator("li", { hasText: "Pit Crew Two" }).locator("summary").click();
  await page.getByTestId("delete-Pit Crew Two").getByRole("button", { name: "Delete subteam" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("subteams").locator("li", { hasText: "Pit Crew Two" })).toHaveCount(0);
});

test("archiving a used subteam takes it out of pickers; restoring brings it back", async ({ page }) => {
  const person = await withDb(async (db) => {
    const season = (await db.query(`select id from "Season" where "isActive"`)).rows[0].id;
    const sub = (await db.query(`insert into "Subteam" (id, "seasonId", name) values ('e2e-archive', $1, 'Archive Me') returning id`, [season])).rows[0].id;
    const p = (await db.query(`select p.id from "Person" p where p.kind = 'MEMBER' and p.active order by p.id limit 1 offset 15`)).rows[0].id;
    await db.query(`insert into "SubteamMembership" (id, "personId", "subteamId", "isPrimary") values ('e2e-archive-m', $1, $2, false)`, [p, sub]);
    return p as string;
  });
  await signInAs(page, "planner");
  await page.goto("/planner/subteams");
  await page.getByTestId("subteams").locator("li", { hasText: "Archive Me" }).locator("summary").click();
  await page.getByTestId("archive-Archive Me").getByRole("button", { name: "Archive subteam" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click();
  await expect(page.getByTestId("archived-subteams")).toContainText("Archive Me");
  expect((await withDb((db) => db.query(`select count(*)::int as n from "SubteamMembership" where "personId" = $1 and "subteamId" = 'e2e-archive'`, [person]))).rows[0].n).toBe(0);

  await page.goto("/coverage");
  await expect(page.getByRole("link", { name: "Archive Me" })).toHaveCount(0);

  await page.goto("/planner/subteams");
  await page.getByTestId("archived-subteams").getByRole("button", { name: "Restore" }).click();
  await expect(page.getByTestId("archived-subteams")).toHaveCount(0);
  await expect(page.getByTestId("subteams")).toContainText("Archive Me");
});

test("an admin manages everything about a person; others cannot open it", async ({ page }) => {
  const p = await withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id, p."displayName" as name, p."rosterName" as roster, p.email from "Person" p join "SubteamMembership" m on m."personId" = p.id
        where p.kind = 'MEMBER' and p.active and m.role = 'NONE' group by p.id having count(*) = 1 order by p.id limit 1 offset 2`,
    );
    return rows[0] as { id: string; name: string; roster: string; email: string };
  });
  const original = await withDb(async (db) => (await db.query(`select "subteamId" from "SubteamMembership" where "personId" = $1`, [p.id])).rows[0].subteamId as string);
  try {
    for (const who of ["planner", "mentor"]) {
      await signInAs(page, who);
      expect((await page.goto(`/admin/people/${p.id}`))?.status(), who).toBe(404);
    }
    await signInAs(page, "admin");
    await page.goto(`/admin/people?q=${encodeURIComponent(p.roster)}`);
    await page.getByTestId("admin-people").getByRole("link").first().click();
    await expect(page).toHaveURL(new RegExp(`/admin/people/${p.id}$`));

    const profile = page.getByTestId("admin-profile-form");
    await profile.getByLabel("Name shown in the app").fill("Admin Edited");
    await profile.getByLabel("Pronouns").fill("he/him");
    await profile.getByRole("button", { name: "Save" }).click();
    await expect(profile.getByRole("status")).toHaveText("Saved.");

    const roles = page.getByTestId("admin-roles-form");
    await roles.getByText("Planner (mentors only)").click();
    await roles.getByRole("button", { name: "Save" }).click();
    await expect(roles.getByRole("alert")).toHaveText("Only mentors can be planners.");
    await roles.getByText("Mentor", { exact: true }).click();
    await roles.getByRole("button", { name: "Save" }).click();
    await expect(roles.getByRole("status")).toHaveText("Roles saved.");

    const subteams = page.getByTestId("admin-subteams-form");
    const addTo = await subteams.getByLabel("Add to a subteam").locator("option").nth(1).getAttribute("value");
    await subteams.getByLabel("Add to a subteam").selectOption(addTo!);
    await subteams.getByRole("button", { name: "Save" }).click();
    await expect(subteams.getByRole("status")).toContainText("Subteams saved.");

    const row = (await withDb((db) => db.query(`select "displayName", pronouns, kind, "isPlanner", "nameChosen" from "Person" where id = $1`, [p.id]))).rows[0];
    expect(row).toEqual({ displayName: "Admin Edited", pronouns: "he/him", kind: "MENTOR", isPlanner: true, nameChosen: true });
    expect((await withDb((db) => db.query(`select count(*)::int as n from "SubteamMembership" where "personId" = $1`, [p.id]))).rows[0].n).toBe(2);

    await page.getByTestId("admin-access").getByRole("button", { name: "Deactivate" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
    await expect(page.getByText("Deactivated: they cannot sign in.")).toBeVisible();
    await page.getByTestId("admin-access").getByRole("button", { name: "Reactivate" }).click();
    await expect(page.getByText("Deactivated: they cannot sign in.")).toHaveCount(0);
  } finally {
    await withDb(async (db) => {
      await db.query(
        `update "Person" set "displayName" = $2, "nameChosen" = false, pronouns = null, kind = 'MEMBER', "isPlanner" = false, active = true, "approvedBy" = null, "approvedAt" = null where id = $1`,
        [p.id, p.roster],
      );
      await db.query(`delete from "SubteamMembership" where "personId" = $1 and "subteamId" <> $2`, [p.id, original]);
      await db.query(`update "SubteamMembership" set "isPrimary" = true where "personId" = $1`, [p.id]);
    });
  }
});

test("an admin cannot take away their own admin rights here", async ({ page }) => {
  await signInAs(page, "admin");
  const id = await withDb(async (db) => (await db.query(`select id from "Person" where email = 'rowan.serverly@team1619.test'`)).rows[0].id as string);
  await page.goto(`/admin/people/${id}`);
  await expect(page.getByTestId("admin-roles-form").getByRole("checkbox", { name: /Admin/ })).toBeDisabled();
  await expect(page.getByTestId("admin-access").getByRole("button", { name: "Deactivate" })).toHaveCount(0);
});
