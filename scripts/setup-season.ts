/**
 * Production-safe: creates the 2026–27 season and calendar (prisma/season-setup.ts) and
 * generates its shifts. No people (import the roster next). Safe to re-run.
 *   npx tsx scripts/setup-season.ts
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { setupSeason } from "../prisma/season-setup";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
setupSeason(db)
  .then((r) => console.log(`Season "${r.season.name}" ready.`, r.generated ? { generated: r.generated } : "Shifts already present."))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
