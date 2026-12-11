import { expect, test } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

// Diets and food allergies: set in Settings or by a planner, and seen by the meal coordinator
// on a meal's day page, never by members, mentors or on the counts-only Meals list.
test.describe.configure({ timeout: 120_000 });

const DAY = "2027-02-06"; // a Saturday: lunch from the morning and afternoon shifts, dinner from the evening

async function people() {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id, p."displayName" as name, p.kind, m."subteamId" as subteam from "Person" p
       join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
       where p.active and not p."isPlanner" and p.kind in ('MEMBER', 'MENTOR')
       order by p.kind desc, p.id limit 40`,
    );
    const members = rows.filter((r) => r.kind === "MEMBER");
    return { a: members[11], b: members[12], m: rows.find((r) => r.kind === "MENTOR") } as Record<string, { id: string; name: string; subteam: string }>;
  });
}

async function setFood(id: string, allergens: string[], diets: string[], note: string | null, chosen = false) {
  await withDb((db) =>
    db.query(`update "Person" set allergens = $2::text[], diets = $3::text[], "foodNote" = $4, "foodChosen" = $5 where id = $1`, [
      id,
      allergens,
      diets,
      note,
      chosen,
    ]),
  );
}

async function food(id: string) {
  return withDb(async (db) => (await db.query(`select allergens, diets, "foodNote", "foodChosen" from "Person" where id = $1`, [id])).rows[0]);
}

async function insert(personId: string, code: string, subteamId: string) {
  await withDb((db) =>
    db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", status, "updatedAt")
       select gen_random_uuid()::text, $1, s.id, $3, $1, 'PLANNED', now() from "Shift" s where s."localDate" = $4 and s.code = $2`,
      [personId, code, subteamId, DAY],
    ),
  );
}

test("a member notes their allergies and diet in Settings, and only that it changed is audited", async ({ page }) => {
  const { a } = await people();
  await setFood(a.id, [], [], null);
  try {
    await signInAsId(page, a.id);
    await page.goto("/settings");
    const form = page.getByTestId("food-form");
    await form.getByText("Peanuts", { exact: true }).click();
    await form.getByText("Sesame", { exact: true }).click();
    await form.getByText("Vegetarian", { exact: true }).click();
    await form.getByLabel("Anything else").fill("  Severe:   carries an EpiPen ");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByRole("status")).toHaveText("Saved.");
    expect(await food(a.id)).toEqual({ allergens: ["peanuts", "sesame"], diets: ["vegetarian"], foodNote: "Severe: carries an EpiPen", foodChosen: true });

    // The audit row says it changed, not what it is.
    const audit = await withDb(async (db) => (await db.query(`select before, after from "AuditLog" where "entityId" = $1 and action = 'food-update' order by "createdAt" desc limit 1`, [a.id])).rows[0]);
    expect(audit).toEqual({ before: null, after: null });

    await page.reload();
    await expect(form.getByRole("checkbox", { name: "Peanuts" })).toBeChecked();
  } finally {
    await setFood(a.id, [], [], null);
  }
});

test("the meal coordinator sees who is eating and what to plan for; members, mentors and leads can't", async ({ page }) => {
  const { a, b, m } = await people();
  await clearSignups([a.id, b.id, m.id]);
  await setFood(a.id, ["peanuts"], ["vegetarian"], "No shared fryer");
  await setFood(b.id, ["peanuts", "milk"], [], null);
  await setFood(m.id, [], [], null);
  try {
    await insert(a.id, "M", a.subteam);
    await insert(b.id, "A", b.subteam);
    await insert(m.id, "M", m.subteam);
    await insert(b.id, "E", b.subteam);

    await signInAs(page, "meal-coordinator");
    await page.goto("/meals?week=2027-02-01");
    // The Meals list stays counts only.
    const list = await (await page.request.get("/meals?week=2027-02-01")).text();
    for (const name of [a.name, b.name, m.name]) expect(list.includes(name), name).toBe(false);

    await page.locator(`[data-testid="meal-day-link"][href="/meals/${DAY}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/meals/${DAY}$`));
    const lunch = page.locator('[data-testid="meal-day"][data-meal="LUNCH"]');
    await expect(lunch.getByTestId("meal-day-total")).toHaveText("3");
    for (const p of [a, b, m]) await expect(lunch.getByTestId("meal-eaters")).toContainText(p.name);
    const peanuts = lunch.locator('[data-testid="need"][data-need="peanuts"]');
    await expect(peanuts).toContainText("Peanuts allergy · 2");
    await expect(peanuts).toContainText(a.name);
    await expect(peanuts).toContainText(b.name);
    await expect(lunch.locator('[data-testid="need"][data-need="vegetarian"]')).toContainText(a.name);
    await expect(lunch.getByTestId("need-note")).toContainText("No shared fryer");

    // Dinner: only b.
    const dinner = page.locator('[data-testid="meal-day"][data-meal="DINNER"]');
    await expect(dinner.getByTestId("meal-day-total")).toHaveText("1");
    await expect(dinner.getByTestId("meal-eaters")).not.toContainText(a.name);
    await expect(dinner.locator('[data-testid="need"][data-need="milk"]')).toContainText(b.name);

    for (const who of ["member", "mentor", "member-lead"]) {
      await signInAs(page, who);
      expect((await page.goto(`/meals/${DAY}`))?.status(), who).toBe(404);
    }
  } finally {
    await clearSignups([a.id, b.id, m.id]);
    for (const p of [a, b, m]) await setFood(p.id, [], [], null);
  }
});

test("a planner sets someone's allergies from their page", async ({ page }) => {
  const { b } = await people();
  await setFood(b.id, [], [], null);
  try {
    await signInAs(page, "planner");
    await page.goto(`/planner/people/${b.id}`);
    await expect(page.getByTestId("planner-food-summary")).toHaveText("Nothing noted");
    await page.getByText("Diets and allergies").click();
    const form = page.getByTestId("planner-food-form");
    await form.getByText("Shellfish", { exact: true }).click();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByRole("status")).toHaveText("Saved.");
    expect(await food(b.id)).toMatchObject({ allergens: ["shellfish"], foodChosen: true });
    await page.reload();
    await expect(page.getByTestId("planner-food-summary")).toHaveText("Shellfish");
  } finally {
    await setFood(b.id, [], [], null);
  }
});

test("the meal coordinator manages the lists: add, rename (picks kept), remove (taken off everyone); members can't", async ({ page }) => {
  const { a } = await people();
  const clean = () => withDb((db) => db.query(`delete from "FoodOption" where key like 'mustard%'`));
  await clean();
  try {
    await signInAs(page, "meal-coordinator");
    await page.goto("/meals");
    await page.getByRole("link", { name: "Diets and allergies" }).click();
    await expect(page).toHaveURL(/\/meals\/options$/);

    const add = page.getByTestId("add-food-ALLERGY");
    await add.getByLabel("Add an allergy").fill("Peanut");
    await add.getByRole("button", { name: "Add" }).click();
    await expect(add.getByRole("alert")).toHaveText("“Peanuts” is already on the allergies list.");
    await add.getByLabel("Add an allergy").fill("Mustard");
    await add.getByRole("button", { name: "Add" }).click();
    await expect(add.getByRole("status")).toHaveText("Added Mustard.");

    await setFood(a.id, ["mustard"], [], null);
    await page.reload();
    const row = page.locator('[data-testid="food-option"][data-key="mustard"]');
    await expect(row).toContainText("Picked by 1 person");
    await row.getByLabel("Name of Mustard").fill("Mustard seed");
    await row.getByRole("button", { name: "Rename" }).click();
    await expect(row.getByRole("status")).toHaveText("Renamed.");
    expect((await food(a.id)).allergens).toEqual(["mustard"]);

    await signInAsId(page, a.id);
    await page.goto("/settings");
    await expect(page.getByTestId("food-form").getByRole("checkbox", { name: "Mustard seed" })).toBeChecked();
    expect((await page.goto("/meals/options"))?.status()).toBe(404);

    await signInAs(page, "meal-coordinator");
    await page.goto("/meals/options");
    await page.locator('[data-testid="food-option"][data-key="mustard"]').getByRole("button", { name: "Remove" }).click();
    await expect(page.getByRole("dialog")).toContainText("It comes off the 1 person who picked it, for good.");
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await expect(page.locator('[data-testid="food-option"][data-key="mustard"]')).toHaveCount(0);
    expect((await food(a.id)).allergens).toEqual([]);
  } finally {
    await clean();
    await setFood(a.id, [], [], null);
  }
});
