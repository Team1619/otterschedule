import { expect, test, type Locator, type Page } from "@playwright/test";
import { clearSignups, signInAsId, withDb } from "./helpers";

test.describe.configure({ timeout: 120_000 });

// Colors axe can't judge: text on Home's next-shift card, and the season map's color blocks
// (WCAG 2.2 AA: 4.5:1 for text, 3:1 for icons and blocks), measured as rendered.

async function aMember() {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id, m."subteamId" from "Person" p join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
       where p.kind = 'MEMBER' and m.role = 'NONE' order by p."displayName" limit 1`,
    );
    return rows[0] as { id: string; subteamId: string };
  });
}

async function signUp(personId: string, subteamId: string, date: string, code: string) {
  await withDb((db) =>
    db.query(
      `insert into "Signup" (id, "personId", "shiftId", "subteamId", "createdById", status, "updatedAt")
       select gen_random_uuid()::text, $1, s.id, $2, $1, 'PLANNED', now() from "Shift" s
       where s."localDate" = $3 and s.code = $4::"ShiftCode" limit 1`,
      [personId, subteamId, date, code],
    ),
  );
}

/** A computed color, as [r, g, b] in 0..255. */
const rgb = (el: Locator, prop: "color" | "backgroundColor" | "borderTopColor") =>
  el.evaluate((e, p) => {
    const m = getComputedStyle(e)[p].match(/[\d.]+/g)!;
    return m.slice(0, 3).map(Number);
  }, prop);

function ratio(a: number[], b: number[]) {
  const lum = (c: number[]) => {
    const [r, g, bl] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

async function useTheme(page: Page, theme: "light" | "dark") {
  await page.context().addCookies([{ name: "theme", value: theme, url: "http://localhost:3000" }]);
}

for (const theme of ["light", "dark"] as const) {
  test(`Home's "Change or drop" and the season map's colors are readable (${theme})`, async ({ page }) => {
    const m = await aMember();
    await clearSignups([m.id]);
    try {
      await signUp(m.id, m.subteamId, "2027-01-09", "M"); // the next shift, on Home
      await signUp(m.id, m.subteamId, "2027-03-01", "E"); // the Monday before a competition
      await signInAsId(page, m.id);
      await useTheme(page, theme);

      // Home: the card's link and its icon against the card.
      await page.goto("/");
      const card = page.getByTestId("home-next-shift");
      const link = card.getByRole("link", { name: "Change or drop" });
      const cardBg = await rgb(card, "backgroundColor");
      expect(ratio(await rgb(link, "color"), cardBg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(await rgb(link.locator("svg"), "color"), cardBg)).toBeGreaterThanOrEqual(3);

      // Season map: each signed-up block against its day, and against a competition band.
      await page.goto("/calendar?view=month&date=2027-03-01");
      const filled = page.locator('[data-testid="map-zone"][data-filled="true"]');
      await expect(filled).toHaveCount(2);
      const signedUp = await rgb(filled.first(), "backgroundColor");
      for (const zone of await filled.all()) {
        const day = zone.locator("xpath=..");
        expect(ratio(await rgb(zone, "backgroundColor"), await rgb(day, "backgroundColor"))).toBeGreaterThanOrEqual(3);
      }
      const band = page.getByTestId("map-band").filter({ hasText: /\S/ }).first();
      const bandBg = await rgb(band, "backgroundColor");
      const competition = page.locator('[data-testid="map-day"][data-kind="COMPETITION"]').first();
      const outline = await rgb(competition, "borderTopColor");
      expect(ratio(await rgb(band, "color"), bandBg)).toBeGreaterThanOrEqual(4.5); // the name
      expect(ratio(outline, await rgb(competition, "backgroundColor"))).toBeGreaterThanOrEqual(3); // the day's outline
      expect(ratio(signedUp, bandBg)).toBeGreaterThanOrEqual(3); // Signed up vs Competition

      // The legend draws them the same way.
      const legend = page.getByTestId("map-legend");
      const swatch = (name: string) => legend.locator("li", { hasText: name }).locator("span").first();
      expect(await rgb(swatch("Signed up"), "backgroundColor")).toEqual(signedUp);
      expect(await rgb(swatch("Competition"), "borderTopColor")).toEqual(outline);
      expect(await rgb(swatch("Competition"), "backgroundColor")).toEqual(await rgb(competition, "backgroundColor"));
    } finally {
      await clearSignups([m.id]);
    }
  });
}
