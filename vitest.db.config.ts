import { defineConfig } from "vitest/config";

// Integration tests that run the real signup service against the compose database
// (`docker compose -f compose.dev.yaml up db`, fake data only). Run with: npm run test:db
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["src/**/*.dbtest.ts"],
    environment: "node",
    setupFiles: ["./vitest.db.setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://otterschedule:otterschedule-dev@localhost:5433/otterschedule",
      // Before the example season, like the dev stack (compose.dev.yaml), so its shifts are all to come.
      DEV_CLOCK: process.env.DEV_CLOCK ?? "2026-12-01T12:00:00-07:00",
      ROSTER_EMAIL_DOMAIN: process.env.ROSTER_EMAIL_DOMAIN ?? "team1619.test",
    },
  },
});
