/**
 * Production-safe: creates a season from a season config file (see
 * config/examples/team-1619/season.json) and generates its shifts. No people: import the
 * roster next. Safe to re-run. The new season becomes the active one.
 *   npx tsx scripts/setup-season.ts path/to/season.json
 *   npx tsx scripts/setup-season.ts - < season.json      (read from standard input)
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { databaseUrl } from "../src/lib/database-url";
import { parseSeasonConfig } from "../src/lib/season-config";
import { setupSeason } from "../prisma/season-setup";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npx tsx scripts/setup-season.ts <season.json | ->");
  process.exit(2);
}
let raw: unknown;
try {
  raw = JSON.parse(readFileSync(file === "-" ? 0 : file, "utf8"));
} catch (e) {
  console.error(`Could not read ${file === "-" ? "standard input" : file} as JSON: ${(e as Error).message}`);
  process.exit(2);
}
const parsed = parseSeasonConfig(raw);
if (!parsed.ok) {
  console.error("The season config has problems:\n" + parsed.errors.map((e) => `  - ${e}`).join("\n"));
  process.exit(2);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl() }) });
setupSeason(db, parsed.config)
  .then((r) =>
    console.log(
      `Season "${r.season.name}" ${r.created.season ? "created" : "already present"}.`,
      r.generated ? { generated: r.generated } : "Shifts already present.",
    ),
  )
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
