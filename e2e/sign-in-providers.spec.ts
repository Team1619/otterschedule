import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

// Admin -> Sign-in, and a real sign-in through an OpenID Connect provider: a fake one runs in
// this test process. The browser visits its authorize page; the app (in the dev container)
// calls its token and user info endpoints through host.docker.internal.
test.describe.configure({ mode: "serial" });

let idp: Server;
let port = 0;
/** Who the fake provider says is signing in. */
let profile: { sub: string; email: string; name: string; email_verified?: boolean; picture?: string } = { sub: "", email: "", name: "" };
const PICTURE = readFileSync(path.join(import.meta.dirname, "fixtures", "example-icon.png"));

test.beforeAll(async () => {
  idp = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/authorize") {
      const back = new URL(url.searchParams.get("redirect_uri")!);
      back.searchParams.set("code", "fake-code");
      back.searchParams.set("state", url.searchParams.get("state")!);
      res.writeHead(302, { location: back.toString() }).end();
    } else if (url.pathname === "/token") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ access_token: "fake-access", token_type: "Bearer", expires_in: 3600 }));
    } else if (url.pathname === "/picture.png") {
      res.writeHead(200, { "content-type": "image/png" }).end(PICTURE);
    } else if (url.pathname === "/userinfo") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(profile));
    } else res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => idp.listen(0, "0.0.0.0", resolve));
  port = (idp.address() as AddressInfo).port;
});

test.afterAll(async () => {
  idp.close();
  await withDb((db) => db.query(`delete from "AuthProvider"`));
});

async function addProvider(page: Page, opts: { trust?: boolean } = {}) {
  await signInAs(page, "admin");
  await page.goto("/admin/sign-in");
  await page.getByText("OpenID Connect", { exact: true }).click();
  const form = page.getByTestId("add-OIDC");
  await form.getByLabel("ID", { exact: true }).fill("test-idp");
  await form.getByLabel("Button label").fill("Sign in with Test IdP");
  await form.getByLabel("Button icon").selectOption("key");
  await form.getByLabel("Button style").selectOption("tonal");
  await form.getByLabel("Client ID").fill("fake-client");
  await form.getByLabel("Client secret").fill("fake-secret");
  await form.getByLabel("Authorization URL").fill(`http://localhost:${port}/authorize`);
  await form.getByLabel("Token URL").fill(`http://host.docker.internal:${port}/token`);
  await form.getByLabel("User info URL").fill(`http://host.docker.internal:${port}/userinfo`);
  if (opts.trust) await form.getByText("Trust this provider's email addresses").click();
  await form.getByRole("button", { name: "Add provider" }).click();
  await expect(form.getByRole("status")).toHaveText("Sign in with Test IdP added.");
}

async function signInWithTestIdp(page: Page) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByTestId("sign-in-test-idp").click();
}

test("an admin adds a provider: its secret is stored encrypted and its button appears on the sign-in page", async ({ page }) => {
  await withDb((db) => db.query(`delete from "AuthProvider"`));
  await addProvider(page);
  const row = (await withDb((db) => db.query(`select "clientSecretSealed", "trustEmails" from "AuthProvider" where slug = 'test-idp'`))).rows[0];
  expect(row.clientSecretSealed).toMatch(/^v1\./);
  expect(row.clientSecretSealed).not.toContain("fake-secret");
  await expect(page.getByTestId("callback-test-idp")).toHaveValue("http://localhost:3000/api/auth/callback/test-idp");
  const audit = (await withDb((db) => db.query(`select "after"::text from "AuditLog" where "entityType" = 'AuthProvider' order by "createdAt" desc limit 1`))).rows[0];
  expect(audit.after).not.toContain("fake-secret");

  await page.context().clearCookies();
  await page.goto("/login");
  await expect(page.getByTestId("sign-in-test-idp")).toHaveText("Sign in with Test IdP");
});

test("a roster member signs in through the provider when it says the address is verified; their picture is copied in", async ({ page }) => {
  const person = (await withDb((db) => db.query(`select id, email, "displayName" from "Person" where kind = 'MENTOR' and active order by "displayName" limit 1`))).rows[0];
  await withDb((db) => db.query(`delete from "PersonPhoto" where "personId" = $1`, [person.id]));
  profile = { sub: "idp-1", email: person.email, name: person.displayName, email_verified: true, picture: `http://host.docker.internal:${port}/picture.png` };
  try {
    await signInWithTestIdp(page);
    await expect(page).toHaveURL("http://localhost:3000/");
    await expect(page.getByTestId("viewer-name")).toContainText(person.displayName);
    // The picture is copied just after the session starts: wait for it.
    await expect.poll(async () => (await withDb((db) => db.query(`select 1 from "PersonPhoto" where "personId" = $1`, [person.id]))).rowCount).toBe(1);
    const stored = await withDb(async (db) => ({
      photo: (await db.query(`select source, "contentType" from "PersonPhoto" where "personId" = $1`, [person.id])).rows,
      // The provider's address is not kept once the picture is copied.
      image: (await db.query(`select u.image from "user" u join "Person" p on p."userId" = u.id where p.id = $1`, [person.id])).rows[0].image,
    }));
    // Re-encoded like an upload.
    expect(stored).toEqual({ photo: [{ source: "PROVIDER", contentType: "image/webp" }], image: null });
    await page.reload();
    await expect(page.getByTestId("viewer-name").getByTestId("avatar-photo")).toBeVisible();
  } finally {
    await withDb((db) => db.query(`delete from "PersonPhoto" where "personId" = $1`, [person.id]));
    profile.picture = undefined;
  }
});

test("an unverified address, or one outside the team's domain, is turned away", async ({ page }) => {
  const person = (await withDb((db) => db.query(`select email from "Person" where kind = 'MEMBER' and active order by "displayName" limit 1 offset 3`))).rows[0];
  profile = { sub: "idp-2", email: person.email, name: "Unverified", email_verified: false };
  await signInWithTestIdp(page);
  await expect(page).toHaveURL(/\/login\?error=/);

  profile = { sub: "idp-3", email: "stranger@elsewhere.test", name: "Outsider", email_verified: true };
  await signInWithTestIdp(page);
  await expect(page).toHaveURL(/\/login\?error=/);
  expect((await withDb((db) => db.query(`select count(*)::int as n from "Person" where email = 'stranger@elsewhere.test'`))).rows[0].n).toBe(0);
});

test("someone new on the team's domain onboards, waits, and is let in by a planner", async ({ page }) => {
  const email = "new.joiner@team1619.test";
  const cleanup = () =>
    withDb(async (db) => {
      await db.query(`delete from "AuditLog" where "entityId" in (select id from "Person" where email = $1)`, [email]);
      await db.query(`delete from "Person" where email = $1`, [email]);
      await db.query(`delete from "user" where email = $1`, [email]);
    });
  await cleanup();
  try {
    profile = { sub: "idp-new", email, name: "Nova Joiner", email_verified: true };
    await signInWithTestIdp(page);
    await expect(page).toHaveURL(/\/welcome$/);
    // Nothing else opens until they are let in.
    await page.goto("/coverage");
    await expect(page).toHaveURL(/\/welcome$/);

    const form = page.getByTestId("onboarding");
    await form.getByLabel("Pronouns (optional)").fill("she/her");
    await form.getByText("Mentor (an approved adult mentor", { exact: false }).click();
    const fab = await form.getByLabel("Primary subteam (members and mentors)").locator("option", { hasText: "Fabrication" }).getAttribute("value");
    await form.getByLabel("Primary subteam (members and mentors)").selectOption(fab!);
    await form.getByLabel("Lead role on your primary subteam").selectOption("LEAD_MENTOR");
    await form.getByRole("button", { name: "Send to a planner" }).click();
    await expect(page.getByTestId("waiting")).toContainText("Mentor");
    await expect(page.getByTestId("waiting")).toContainText("Fabrication");

    const asked = (await withDb((db) => db.query(`select pending, onboarded, kind, "requestedKind" from "Person" where email = $1`, [email]))).rows[0];
    expect(asked).toEqual({ pending: true, onboarded: true, kind: "MEMBER", requestedKind: "MENTOR" });

    await signInAs(page, "planner");
    await page.goto("/planner/requests");
    const card = page.getByTestId(`waiting-${email}`);
    await expect(card).toContainText("Nova Joiner (she/her)");
    await expect(card).toContainText("Lead mentor, Fabrication");
    await card.getByRole("button", { name: "Let them in" }).click();
    await expect(page.getByTestId(`waiting-${email}`)).toHaveCount(0);
    const approved = (await withDb((db) => db.query(`select pending, kind, "requestedKind", "approvedBy" from "Person" where email = $1`, [email]))).rows[0];
    expect(approved).toMatchObject({ pending: false, kind: "MENTOR", requestedKind: null });
    expect(approved.approvedBy).toBeTruthy();
    const role = (await withDb((db) => db.query(`select m.role, m."requestedRole" from "SubteamMembership" m join "Person" p on p.id = m."personId" where p.email = $1`, [email]))).rows;
    expect(role).toEqual([{ role: "LEAD_MENTOR", requestedRole: null }]);

    await signInWithTestIdp(page);
    await expect(page).toHaveURL("http://localhost:3000/");
    await expect(page.getByTestId("viewer-name")).toContainText("Nova Joiner");
  } finally {
    await cleanup();
  }
});

test("trusting the provider's addresses lets a provider without email_verified sign people in", async ({ page }) => {
  await signInAs(page, "admin");
  await page.goto("/admin/sign-in");
  const card = page.getByTestId("provider-test-idp");
  await card.getByText("Edit").click();
  await card.getByText("Trust this provider's email addresses").click();
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByRole("status").first()).toHaveText("Sign in with Test IdP saved.");
  // The secret was left blank: the saved one is kept.
  expect((await withDb((db) => db.query(`select "trustEmails" from "AuthProvider" where slug = 'test-idp'`))).rows[0].trustEmails).toBe(true);

  const person = (await withDb((db) => db.query(`select email, "displayName" from "Person" where kind = 'MEMBER' and active order by "displayName" limit 1 offset 5`))).rows[0];
  profile = { sub: "idp-4", email: person.email, name: person.displayName };
  await signInWithTestIdp(page);
  await expect(page.getByTestId("viewer-name")).toContainText(person.displayName);
});

test("a hidden provider leaves the sign-in page; only admins can open the settings", async ({ page }) => {
  await signInAs(page, "admin");
  await page.goto("/admin/sign-in");
  const card = page.getByTestId("provider-test-idp");
  await card.getByText("Edit").click();
  await card.getByText("Show on the sign-in page").click();
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card).toContainText("hidden");
  await page.context().clearCookies();
  await page.goto("/login");
  await expect(page.getByTestId("sign-in-test-idp")).toHaveCount(0);

  for (const who of ["planner", "mentor"]) {
    await signInAs(page, who);
    expect((await page.goto("/admin/sign-in"))?.status(), who).toBe(404);
  }
});

test("with open joining on, waiting people are let in and a new team email goes straight from onboarding to Home", async ({ page }) => {
  const waiting = "still.waiting@team1619.test";
  const joiner = "open.joiner@team1619.test";
  const cleanup = () =>
    withDb(async (db) => {
      await db.query(`delete from "AppSettings"`);
      await db.query(`delete from "AuditLog" where "entityId" in (select id from "Person" where email = any($1))`, [[waiting, joiner]]);
      await db.query(`delete from "Person" where email = any($1)`, [[waiting, joiner]]);
      await db.query(`delete from "user" where email = any($1)`, [[waiting, joiner]]);
    });
  await cleanup();
  try {
    await withDb((db) =>
      db.query(`insert into "Person" (id, email, "displayName", "rosterName", kind, pending, "updatedAt") values ('e2e-waiting', $1, 'Wren Waiting', 'Wren Waiting', 'MEMBER', true, now())`, [waiting]),
    );
    await signInAs(page, "admin");
    await page.goto("/admin/sign-in");
    const form = page.getByTestId("open-joining-form");
    await form.getByRole("switch").check();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByRole("status")).toHaveText("Saved. 1 person waiting was let in.");
    expect((await withDb((db) => db.query(`select pending from "Person" where email = $1`, [waiting]))).rows[0].pending).toBe(false);

    // The test before this one hid the provider from the sign-in page.
    await withDb((db) => db.query(`update "AuthProvider" set enabled = true where slug = 'test-idp'`));
    profile = { sub: "idp-open", email: joiner, name: "Oak Joiner", email_verified: true };
    await signInWithTestIdp(page);
    await expect(page).toHaveURL(/\/welcome$/);
    const onboarding = page.getByTestId("onboarding");
    const first = await onboarding.getByLabel("Primary subteam (members and mentors)").locator("option").nth(1).getAttribute("value");
    await onboarding.getByLabel("Primary subteam (members and mentors)").selectOption(first!);
    await onboarding.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL("http://localhost:3000/");
    await expect(page.getByTestId("viewer-name")).toContainText("Oak Joiner");
  } finally {
    await cleanup();
  }
});
