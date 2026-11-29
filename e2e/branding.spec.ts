import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { signInAs, withDb } from "./helpers";

// Admin -> Team: the team's logo, dark-mode logo and icon. Fake images only (e2e/fixtures).
const fixture = (name: string) => path.join(import.meta.dirname, "fixtures", name);

test.afterEach(async () => {
  await withDb((db) => db.query(`delete from "TeamAsset"`));
});

async function upload(page: Page, kind: string, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  const card = page.getByTestId(`asset-${kind}`);
  await card.locator('input[type="file"]').setInputFiles(file);
  await card.getByRole("button", { name: /Upload|Replace/ }).click();
  return card;
}

test("an admin uploads a logo; it shows in the top bar and on the sign-in page, served safely", async ({ page, browser }) => {
  await signInAs(page, "admin");
  await page.goto("/admin/team");
  const card = await upload(page, "LOGO", fixture("example-logo.svg"));
  await expect(card.getByRole("status")).toHaveText("Logo saved.");
  await expect(card.getByRole("img", { name: "Current logo" })).toBeVisible();

  const logo = page.locator("header").getByTestId("team-logo");
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute("alt", ""); // the team's name is written beside it
  const src = (await logo.getAttribute("src"))!;
  expect(src).toMatch(/^\/brand\/logo\?v=[0-9a-f]{16}$/);

  const res = await page.request.get(src);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/svg+xml");
  expect(res.headers()["content-security-policy"]).toContain("sandbox");
  expect(res.headers()["cache-control"]).toContain("immutable");

  const visitor = await browser.newPage();
  await visitor.goto("/login");
  await expect(visitor.getByTestId("team-logo")).toBeVisible();
  await visitor.close();

  await card.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.locator("header").getByTestId("team-logo")).toHaveCount(0);
  expect((await page.request.get("/brand/logo")).status()).toBe(404);
});

test("a dark-mode logo replaces the logo in dark mode only; an icon becomes the favicon", async ({ page, context }) => {
  await signInAs(page, "admin");
  await page.goto("/admin/team");
  await upload(page, "LOGO", fixture("example-logo.svg"));
  await expect(page.getByTestId("asset-LOGO").getByRole("status")).toHaveText("Logo saved.");
  await upload(page, "LOGO_DARK", fixture("example-logo-dark.svg"));
  await expect(page.getByTestId("asset-LOGO_DARK").getByRole("status")).toHaveText("Dark-mode logo saved.");
  await upload(page, "ICON", fixture("example-icon.png"));
  await expect(page.getByTestId("asset-ICON").getByRole("status")).toHaveText("Icon saved.");

  await context.addCookies([{ name: "theme", value: "light", url: "http://localhost:3000" }]);
  await page.goto("/");
  const header = page.locator("header");
  await expect(header.getByTestId("team-logo")).toBeVisible();
  await expect(header.getByTestId("team-logo-dark")).toBeHidden();
  expect(await page.locator('link[rel="icon"]').getAttribute("href")).toMatch(/^\/brand\/icon\?v=/);

  await context.addCookies([{ name: "theme", value: "dark", url: "http://localhost:3000" }]);
  await page.reload();
  await expect(header.getByTestId("team-logo")).toBeHidden();
  await expect(header.getByTestId("team-logo-dark")).toBeVisible();
});

test("unsafe or unsupported files are refused with a reason, and nothing is saved", async ({ page }) => {
  await signInAs(page, "admin");
  await page.goto("/admin/team");
  const card = await upload(page, "LOGO", {
    name: "logo.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
  });
  await expect(card.getByRole("alert")).toHaveText("This SVG has scripts. Save it as a plain drawing, or use PNG.");
  await upload(page, "LOGO", { name: "logo.png", mimeType: "image/png", buffer: Buffer.from("GIF89a not really a png") });
  await expect(card.getByRole("alert")).toHaveText("Use a PNG, WebP or SVG image.");
  expect((await withDb((db) => db.query(`select count(*)::int as n from "TeamAsset"`))).rows[0].n).toBe(0);
});

test("only admins can open the page that uploads images", async ({ page }) => {
  for (const who of ["planner", "mentor", "member"]) {
    await signInAs(page, who);
    expect((await page.goto("/admin/team"))?.status(), who).toBe(404);
  }
});
