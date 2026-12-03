import path from "node:path";
import { expect, test } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

// Settings, from the account menu: name, pronouns, picture, subteams. Fake people and images only.
const fixture = (name: string) => path.join(import.meta.dirname, "fixtures", name);

async function member() {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id, p."displayName" as name, p."rosterName" as roster from "Person" p join "SubteamMembership" m on m."personId" = p.id
        where p.kind = 'MEMBER' and p.active and m.role = 'NONE' group by p.id having count(*) = 1 order by p.id limit 1 offset 7`,
    );
    return rows[0] as { id: string; name: string; roster: string };
  });
}

async function restore(id: string, roster: string) {
  await withDb(async (db) => {
    await db.query(
      `update "Person" set "displayName" = $2, "nameChosen" = false, pronouns = null, "photoOptOut" = false, "subteamsChosen" = false where id = $1`,
      [id, roster],
    );
    await db.query(`delete from "PersonPhoto" where "personId" = $1`, [id]);
  });
}

test("from the account menu, a member sets a preferred name and pronouns; the roster name stays", async ({ page }) => {
  const p = await member();
  try {
    await signInAsId(page, p.id);
    await page.getByRole("button", { name: /^Account: / }).click();
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);

    const form = page.getByTestId("profile-form");
    await form.getByLabel("Name").fill("Ace Example");
    await form.getByLabel("Pronouns").fill("they/them");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByRole("status")).toHaveText("Saved.");
    await expect(page.getByTestId("viewer-name")).toContainText("Ace Example");
    await expect(page.getByTestId("settings-roster")).toContainText(p.roster);

    const row = (await withDb((db) => db.query(`select "displayName", "rosterName", "nameChosen", pronouns from "Person" where id = $1`, [p.id]))).rows[0];
    expect(row).toEqual({ displayName: "Ace Example", rosterName: p.roster, nameChosen: true, pronouns: "they/them" });

    // Blank goes back to the roster's name.
    await form.getByLabel("Name").fill("");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("viewer-name")).toContainText(p.roster);
  } finally {
    await restore(p.id, p.roster);
  }
});

test("a picture is uploaded, shown only to signed-in people, and removed for good", async ({ page, browser }) => {
  const p = await member();
  try {
    await signInAsId(page, p.id);
    await page.goto("/settings");
    const profile = page.getByTestId("settings-profile");
    await profile.locator('input[type="file"]').setInputFiles(fixture("example-icon.png"));
    await page.getByTestId("photo-save").click();
    await profile.getByRole("button", { name: "Upload a picture" }).click();
    await expect(profile.getByRole("status")).toHaveText("Picture saved.");

    const photo = page.getByTestId("viewer-name").getByTestId("avatar-photo");
    await expect(photo).toBeVisible();
    const src = (await photo.getAttribute("src"))!;
    expect(src).toMatch(new RegExp(`^/people/${p.id}/photo\\?v=[0-9a-f]{16}$`));
    expect((await page.request.get(src)).status()).toBe(200);

    const stranger = await browser.newContext();
    expect((await stranger.request.get(`http://localhost:3000${src}`)).status()).toBe(404);
    await stranger.close();

    // An SVG is never accepted as a picture.
    await profile.locator('input[type="file"]').setInputFiles(fixture("example-logo.svg"));
    await profile.getByRole("button", { name: "Replace picture" }).click();
    await expect(profile.getByRole("alert")).toHaveText("Use a PNG, JPEG or WebP picture.");

    await profile.getByRole("button", { name: "Remove picture" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await expect(page.getByTestId("viewer-name").getByTestId("avatar-photo")).toHaveCount(0);
    const row = (await withDb((db) => db.query(`select "photoOptOut" from "Person" where id = $1`, [p.id]))).rows[0];
    expect(row.photoOptOut).toBe(true);
  } finally {
    await restore(p.id, p.roster);
  }
});

test("a member changes their subteams; upcoming signups under a subteam they leave move to the new primary", async ({ page }) => {
  const p = await member();
  const [old, next, extra] = await withDb(async (db) => {
    const mine = (await db.query(`select "subteamId" as id from "SubteamMembership" where "personId" = $1`, [p.id])).rows[0].id as string;
    const others = (await db.query(`select id from "Subteam" where id <> $1 and "seasonId" = (select "seasonId" from "Subteam" where id = $1) order by name limit 2`, [mine])).rows;
    return [mine, others[0].id as string, others[1].id as string];
  });
  const shift = await withDb(async (db) => (await db.query(`select id from "Shift" where "localDate" = '2027-02-02' and status = 'OPEN' limit 1`)).rows[0].id as string);
  await clearSignups([p.id]);
  try {
    await withDb((db) =>
      db.query(`insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", "updatedAt") values ('e2e-settings', $1, $2, $3, $1, now())`, [p.id, shift, old]),
    );
    await signInAsId(page, p.id);
    await page.goto("/settings");
    const form = page.getByTestId("subteams-form");
    await form.getByLabel("Primary subteam").selectOption(next);
    await form.locator(`input[name="secondary"][value="${extra}"]`).check();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByRole("status")).toHaveText("Subteams saved. 1 upcoming signup moved to your primary subteam.");

    const state = await withDb(async (db) => ({
      memberships: (await db.query(`select "subteamId", "isPrimary" from "SubteamMembership" where "personId" = $1 order by "isPrimary" desc`, [p.id])).rows,
      signup: (await db.query(`select "subteamId" from "Signup" where id = 'e2e-settings'`)).rows[0].subteamId,
      chosen: (await db.query(`select "subteamsChosen" from "Person" where id = $1`, [p.id])).rows[0].subteamsChosen,
    }));
    expect(state).toEqual({
      memberships: [
        { subteamId: next, isPrimary: true },
        { subteamId: extra, isPrimary: false },
      ],
      signup: next,
      chosen: true,
    });
  } finally {
    await clearSignups([p.id]);
    await withDb((db) => db.query(`update "SubteamMembership" set "subteamId" = $2, "isPrimary" = true where "personId" = $1 and "subteamId" = $3`, [p.id, old, next]));
    await withDb((db) => db.query(`delete from "SubteamMembership" where "personId" = $1 and "subteamId" = $2`, [p.id, extra]));
    await restore(p.id, p.roster);
  }
});

test("a lead cannot leave the subteam they lead", async ({ page }) => {
  await signInAs(page, "member-lead");
  await page.goto("/settings");
  const form = page.getByTestId("subteams-form");
  const primary = await form.getByLabel("Primary subteam").inputValue();
  const other = await form.getByLabel("Primary subteam").locator(`option:not([value="${primary}"])`).first().getAttribute("value");
  await form.getByLabel("Primary subteam").selectOption(other!);
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toHaveText("You can't leave a subteam you lead. Ask a planner to change lead roles.");
});

test("a planner sees the roster name, removes a picture and hands subteams back to the roster", async ({ page }) => {
  const p = await member();
  try {
    await withDb(async (db) => {
      await db.query(`update "Person" set "displayName" = 'Ace Example', "nameChosen" = true, pronouns = 'he/him', "subteamsChosen" = true where id = $1`, [p.id]);
      await db.query(
        `insert into "PersonPhoto" ("personId", "contentType", data, hash, source, "updatedAt") values ($1, 'image/png', '\\x89504e470d0a1a0a'::bytea, 'e2e0000000000000', 'UPLOAD', now())`,
        [p.id],
      );
    });
    await signInAs(page, "planner");
    await page.goto("/planner/people?q=Ace");
    await expect(page.getByTestId("people")).toContainText("Ace Example (he/him)");
    await page.goto(`/planner/people?q=${encodeURIComponent(p.roster)}`);
    await expect(page.getByTestId("people")).toContainText("Ace Example"); // found by the roster name too

    await page.goto(`/planner/people/${p.id}`);
    await expect(page.getByText(`Roster name: ${p.roster}`)).toBeVisible();
    await page.getByRole("button", { name: "Remove their picture" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    // (A pending button reads "Saving…", so wait on the page's text and the database, not the button.)
    await expect.poll(async () => (await withDb((db) => db.query(`select 1 from "PersonPhoto" where "personId" = $1`, [p.id]))).rowCount).toBe(0);
    await page.reload();
    await page.getByRole("button", { name: "Use the roster's subteams" }).click();
    await expect(page.getByText("They set their own subteams")).toHaveCount(0);
    const row = (await withDb((db) => db.query(`select "subteamsChosen", "photoOptOut" from "Person" where id = $1`, [p.id]))).rows[0];
    expect(row).toEqual({ subteamsChosen: false, photoOptOut: true });
  } finally {
    await restore(p.id, p.roster);
  }
});

test("notifications: planners choose topics and can turn them off on every device; members have none", async ({ page }) => {
  await signInAs(page, "member");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  await expect(page.getByTestId("settings-notifications")).toHaveCount(0);

  await page.context().grantPermissions(["notifications"]);
  await page.context().clearCookies();
  await page.goto("/login");
  const me = await page.locator("form", { has: page.getByTestId("quick-planner") }).locator('input[name="personId"]').inputValue();
  await signInAs(page, "planner");
  try {
    await withDb((db) =>
      db.query(`insert into "PushSubscription" (id, "personId", endpoint, p256dh, auth) values ('e2e-push', $1, 'https://fcm.googleapis.com/fcm/send/e2e-push', $2, $3)`, [
        me,
        "p".repeat(65),
        "a".repeat(16),
      ]),
    );
    await page.goto("/settings");
    const card = page.getByTestId("settings-notifications");
    // This browser has no subscription of its own yet. Headless Chromium in CI reports
    // notifications as blocked even when granted; installed Chrome reports them as off.
    const device = card.getByTestId("push-device");
    await expect(device).toHaveAttribute("data-state", /^(off|blocked)$/);
    if ((await device.getAttribute("data-state")) === "off") await expect(card.getByRole("button", { name: "Turn on for this device" })).toBeVisible();
    else await expect(device).toContainText("Notifications are blocked for this site");
    await expect(card.getByTestId("push-device-count")).toHaveText("On 1 device in all.");

    const topics = card.getByTestId("push-topics");
    await expect(topics.getByRole("switch")).toHaveCount(3);
    await topics.getByText("Shifts short of mentors").click();
    await topics.getByRole("button", { name: "Save" }).click();
    await expect(topics.getByRole("status")).toHaveText("Saved.");
    expect((await withDb((db) => db.query(`select "pushOff" from "Person" where id = $1`, [me]))).rows[0].pushOff).toBe("{MENTOR_SHORT}");

    await card.getByTestId("push-everywhere").getByRole("button", { name: "Turn off everywhere" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Turn off" }).click();
    await expect(card.getByTestId("push-device-count")).toHaveCount(0);
    expect((await withDb((db) => db.query(`select count(*)::int as n from "PushSubscription" where "personId" = $1`, [me]))).rows[0].n).toBe(0);
  } finally {
    await withDb(async (db) => {
      await db.query(`delete from "PushSubscription" where id = 'e2e-push'`);
      await db.query(`update "Person" set "pushOff" = '{}' where id = $1`, [me]);
    });
  }
});

test("a browser whose subscription the server forgot shows as off, so a test never says no device took it (#48)", async ({ page }) => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/e2e-push-forgotten";
  // A stand-in for a browser that subscribed earlier: headless Chromium can't subscribe for real.
  await page.addInitScript((endpoint) => {
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    const sub = { endpoint, options: { applicationServerKey: null }, unsubscribe: async () => true, toJSON: () => ({ endpoint }) };
    navigator.serviceWorker.getRegistration = async () => ({ pushManager: { getSubscription: async () => sub } }) as unknown as ServiceWorkerRegistration;
  }, endpoint);
  await page.goto("/login");
  const me = await page.locator("form", { has: page.getByTestId("quick-planner") }).locator('input[name="personId"]').inputValue();
  await signInAs(page, "planner");
  try {
    await page.goto("/settings");
    const device = page.getByTestId("settings-notifications").getByTestId("push-device");
    // The server has nothing for this browser (turned off everywhere, say): off, ready to turn on.
    await expect(device).toHaveAttribute("data-state", "off");
    await expect(device.getByRole("button", { name: "Turn on for this device" })).toBeVisible();

    await withDb((db) =>
      db.query(`insert into "PushSubscription" (id, "personId", endpoint, p256dh, auth) values ('e2e-push-forgotten', $1, $2, $3, $4)`, [me, endpoint, "p".repeat(65), "a".repeat(16)]),
    );
    await page.reload();
    await expect(device).toHaveAttribute("data-state", "on");
    await expect(device.getByRole("button", { name: "Send a test" })).toBeVisible();
  } finally {
    await withDb((db) => db.query(`delete from "PushSubscription" where id = 'e2e-push-forgotten'`));
  }
});
