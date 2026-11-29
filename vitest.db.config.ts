import { defineConfig } from "vitest/config";

// Integration tests that run the real signup service against the compose database
// (`docker compose -f compose.dev.yaml up db`, fake data only). Run with: npm run test:db
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["src/**/*.dbtest.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 30_000,
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://otterschedule:otterschedule-dev@localhost:5433/otterschedule",
      ROSTER_EMAIL_DOMAIN: process.env.ROSTER_EMAIL_DOMAIN ?? "team1619.test",
    },
  },
});
