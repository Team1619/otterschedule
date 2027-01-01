import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

test.describe.configure({ timeout: 240_000 });

// WCAG 2.2 AA (PRODUCT.md), checked by axe on every screen, in light and dark, at phone width.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const ROUTES: Record<string, string[]> = {
  member: ["/", "/my-shifts?week=2027-02-01", "/my-shifts/repeat", "/my-shifts/calendar-link", "/calendar?view=week&date=2027-02-08", "/calendar?view=month&date=2027-02-01", "/coverage?week=2027-02-01", "/settings"],
  "member-lead": ["/subteam", "/coverage?week=2027-02-01", "/coverage/day?date=2027-02-06", "/coverage/workload", "/coverage/handoffs?week=2027-02-01"],
  planner: [
    "/planner",
    "/planner/season",
    "/planner/templates",
    "/planner/special-dates",
    "/planner/subteams",
    "/planner/people",
    "/planner/requests",
    "/planner/roster",
    "/planner/calendar-changes",
    "/meals",
    "/meals/2027-02-06",
    "/meals/options",
  ],
  admin: ["/", "/settings", "/admin", "/admin/team", "/admin/notifications", "/admin/signups", "/admin/admins?q=a", "/admin/sign-in", "/admin/people"],
};

async function shiftAndPerson() {
  return withDb(async (db) => {
    const shift = await db.query(`select id from "Shift" where "localDate" = '2027-02-02' and status = 'OPEN' limit 1`);
    const person = await db.query(`select id from "Person" where kind = 'MEMBER' and active order by "displayName" limit 1`);
    return { shift: shift.rows[0].id as string, person: person.rows[0].id as string };
  });
}

/**
 * Measure a settled page: hydrated, and with every transition finished. Buttons are disabled
 * until React hydrates and then fade to their color in 150ms; mid-fade they are neither state.
 */
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
}

for (const theme of ["light", "dark"] as const) {
  test(`the sign-in page meets WCAG 2.2 AA (${theme})`, async ({ page, context }) => {
    await context.clearCookies();
    await context.addCookies([{ name: "theme", value: theme, url: "http://localhost:3000" }]);
    await page.goto("/login");
    await settle(page);
    const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const [who, routes] of Object.entries(ROUTES)) {
    test(`${who} screens meet WCAG 2.2 AA (${theme})`, async ({ page, context }) => {
      await signInAs(page, who);
      await context.addCookies([{ name: "theme", value: theme, url: "http://localhost:3000" }]);
      const ids = await shiftAndPerson();
      const extra =
        who === "planner" ? [`/planner/people/${ids.person}?week=2027-02-01`, `/coverage/person/${ids.person}`, `/planner/shifts/${ids.shift}`] : who === "member" ? [`/coverage/shift/${ids.shift}`] : [];
      for (const route of [...routes, ...extra]) {
        await page.goto(route);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        // Open every disclosure, so what is inside is checked too.
        await page.evaluate(() => document.querySelectorAll("details").forEach((d) => d.setAttribute("open", "")));
        await settle(page);
        const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(
          r.violations.map((v) => `${route} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`),
          route,
        ).toEqual([]);
      }
    });
  }
}

for (const theme of ["light", "dark"] as const) {
  for (const width of [390, 1280]) {
    test(`the open week picker meets WCAG 2.2 AA (${theme}, ${width}px)`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 844 });
      await signInAs(page, "member");
      await context.addCookies([{ name: "theme", value: theme, url: "http://localhost:3000" }]);
      await page.goto("/my-shifts?week=2027-02-01");
      await page.getByTestId("week-picker").click();
      await expect(page.getByTestId("week-picker-dialog")).toBeVisible();
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }
}
