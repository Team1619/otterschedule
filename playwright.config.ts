import { defineConfig } from "@playwright/test";

// Runs against the dev stack (`docker compose -f compose.dev.yaml up`) on port 3000.
// Locally it uses the installed Google Chrome (channel "chrome"), so no browser download is
// needed. In CI it uses Playwright's own Chromium (`npx playwright install --with-deps chromium`),
// which matches the Playwright version exactly.
const ci = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  // Tests share one database (and some change roster rows), so run them one at a time.
  workers: 1,
  forbidOnly: ci,
  // In CI, keep a trace of any failing test for the uploaded report.
  reporter: ci ? [["line"], ["html", { open: "never" }]] : "list",
  // The dev server compiles each page and action on first use, which can take several
  // seconds on a busy machine.
  expect: { timeout: 15_000 },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    channel: ci ? undefined : "chrome",
    trace: ci ? "retain-on-failure" : "off",
    headless: true,
    viewport: { width: 390, height: 844 },
  },
});
