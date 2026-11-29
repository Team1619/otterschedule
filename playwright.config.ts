import { defineConfig } from "@playwright/test";

// Runs against the dev stack (`docker compose -f compose.dev.yaml up`) on port 3000.
// Uses the installed Google Chrome (channel "chrome") so no browser download is needed.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  // Tests share one database (and some change roster rows), so run them one at a time.
  workers: 1,
  // The dev server compiles each page and action on first use, which can take several
  // seconds on a busy machine.
  expect: { timeout: 15_000 },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    channel: "chrome",
    headless: true,
    viewport: { width: 390, height: 844 },
  },
});
