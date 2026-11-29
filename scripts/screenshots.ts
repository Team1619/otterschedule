/**
 * Takes the README screenshots from the running dev stack (fake seed data only):
 *
 *   docker compose up --build      # in another terminal
 *   npm run screenshots
 *
 * Writes docs/images/*.png. Phone shots are 390 px wide at 2x, desktop shots 1280 px at 1x.
 * The seed has no signups, so for the shots it signs fake people up for part of the season
 * (ids starting "shot_") and removes those signups afterwards.
 *
 * Team branding: set SCREENSHOT_LOGO (and SCREENSHOT_LOGO_DARK) to image files to show a logo.
 * They are put in the dev database for the shots only and removed afterwards; the files
 * themselves stay wherever they are (a team's logo is never committed).
 */
import { chromium, type Browser, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { validateAsset } from "../src/lib/brand/validate";
import { Client } from "pg";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgresql://otterschedule:otterschedule-dev@localhost:5433/otterschedule";
const OUT = "docs/images";

interface Shot {
  file: string;
  as: string; // a login quick pick: member, member-lead, mentor, planner, meal-coordinator
  path: string;
  device: "phone" | "desktop";
  theme: "light" | "dark";
  /** Sign the viewer up for every shift on these dates first, so their own signups show. */
  mine?: string[];
}

const SHOTS: Shot[] = [
  { file: "signup-phone-light", as: "member", path: "/my-shifts?week=2027-02-01", device: "phone", theme: "light", mine: ["2027-02-01", "2027-02-02"] },
  { file: "signup-phone-dark", as: "member", path: "/my-shifts?week=2027-02-01", device: "phone", theme: "dark", mine: ["2027-02-01", "2027-02-02"] },
  { file: "season-map-phone-light", as: "member", path: "/calendar?view=week&date=2027-02-08", device: "phone", theme: "light" },
  { file: "coverage-desktop-light", as: "mentor", path: "/coverage?week=2027-02-01", device: "desktop", theme: "light" },
];

async function signIn(page: Page, quick: string): Promise<string> {
  await page.goto(`${BASE}/login`);
  const personId = await page
    .locator("form", { has: page.getByTestId(`quick-${quick}`) })
    .locator('input[name="personId"]')
    .inputValue();
  const res = await page.request.post(`${BASE}/api/auth/dev-login`, { data: { personId }, headers: { Origin: BASE } });
  if (!res.ok()) throw new Error(`Dev login as ${quick} failed: ${res.status()} ${await res.text()}`);
  return personId;
}

async function signUpFor(personId: string, dates: string[]) {
  await db.query(
    `INSERT INTO "Signup" ("id", "personId", "shiftId", "subteamId", "createdById", "updatedAt")
     SELECT 'shot_' || md5($1 || s."id"), $1, s."id", m."subteamId", $1, now()
     FROM "Shift" s
     JOIN "SubteamMembership" m ON m."personId" = $1 AND m."isPrimary"
     WHERE s."status" = 'OPEN' AND s."localDate" = ANY($2::date[])
     ON CONFLICT ("personId", "shiftId") DO NOTHING`,
    [personId, dates],
  );
}

async function take(browser: Browser, s: Shot) {
  const phone = s.device === "phone";
  const context = await browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    deviceScaleFactor: phone ? 2 : 1,
    colorScheme: s.theme,
    reducedMotion: "reduce",
  });
  await context.addCookies([{ name: "theme", value: s.theme, url: BASE }]);
  const page = await context.newPage();
  const personId = await signIn(page, s.as);
  if (s.mine) await signUpFor(personId, s.mine);
  await page.goto(`${BASE}${s.path}`);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  await page.screenshot({ path: `${OUT}/${s.file}.png` });
  await context.close();
  console.log(`${OUT}/${s.file}.png`);
}

/** A believable season: about a third of mentors and half of members on each shift. */
const FILL = `
  INSERT INTO "Signup" ("id", "personId", "shiftId", "subteamId", "createdById", "updatedAt")
  SELECT 'shot_' || md5(p."id" || s."id"), p."id", s."id", m."subteamId", p."id", now()
  FROM "Person" p
  JOIN "SubteamMembership" m ON m."personId" = p."id" AND m."isPrimary"
  JOIN "Shift" s ON s."status" = 'OPEN' AND s."startsAt" > now()
  JOIN "Season" se ON se."id" = s."seasonId" AND se."isActive"
  WHERE p."active" AND p."kind" IN ('MEMBER', 'MENTOR')
    AND NOT EXISTS (SELECT 1 FROM "Signup" x WHERE x."personId" = p."id" AND x."shiftId" = s."id")
    AND ('x' || substr(md5(p."id" || s."id"), 1, 4))::bit(16)::int % 100 < CASE WHEN p."kind" = 'MENTOR' THEN 30 ELSE 50 END`;
const CLEAN = `DELETE FROM "Signup" WHERE "id" LIKE 'shot\\_%'`;

mkdirSync(OUT, { recursive: true });
const db = new Client({ connectionString: DATABASE_URL });
await db.connect();
await db.query(CLEAN);
console.log(`Signed up ${(await db.query(FILL)).rowCount} fake signups for the shots.`);

// Logos for the shots, unless the dev database already has its own.
const placed: string[] = [];
for (const [kind, file] of [["LOGO", process.env.SCREENSHOT_LOGO], ["LOGO_DARK", process.env.SCREENSHOT_LOGO_DARK]] as const) {
  if (!file) continue;
  const bytes = new Uint8Array(readFileSync(file));
  const r = validateAsset(bytes);
  if (!r.ok) throw new Error(`${file}: ${r.message}`);
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const res = await db.query(
    `INSERT INTO "TeamAsset" ("kind", "contentType", "data", "hash", "updatedAt") VALUES ($1, $2, $3, $4, now()) ON CONFLICT ("kind") DO NOTHING`,
    [kind, r.contentType, Buffer.from(bytes), hash],
  );
  if (res.rowCount) placed.push(kind);
}
// Locally the installed Google Chrome, as in playwright.config.ts; CI=1 uses Playwright's Chromium.
const browser = await chromium.launch({ channel: process.env.CI ? undefined : "chrome" });
try {
  for (const s of SHOTS) await take(browser, s);
} finally {
  await browser.close();
  await db.query(CLEAN);
  if (placed.length) await db.query(`DELETE FROM "TeamAsset" WHERE "kind" = ANY($1::"TeamAssetKind"[])`, [placed]);
  await db.end();
}
