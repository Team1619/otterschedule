import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["src/**/*.test.ts", "prisma/**/*.test.ts"],
    environment: "node",
    // Ships ES modules with extensionless imports, which Node alone cannot resolve.
    server: { deps: { inline: ["@material/material-color-utilities"] } },
  },
});
