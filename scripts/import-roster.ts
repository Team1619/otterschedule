/**
 * Command-line roster import, for the first import on the server (it creates the first
 * planners) or when nobody can sign in. Same checks as the planner screen.
 *
 *   npx tsx scripts/import-roster.ts roster.csv          # preview only
 *   npx tsx scripts/import-roster.ts roster.csv --apply  # apply
 * Use "-" to read the CSV from standard input, so no copy of the roster (real member data)
 * is left inside the container:
 *   docker compose ... exec -T app npx tsx scripts/import-roster.ts - --apply < roster.csv
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { databaseUrl } from "../src/lib/database-url";
import { applyRoster, previewRoster, RosterRefusal } from "../src/lib/roster/apply";
import { MAX_CSV_BYTES, rosterEmailDomains } from "../src/lib/roster/config";
import { readRoster } from "../src/lib/roster/csv";
import { loadFoodOptions } from "../src/lib/food-options";

async function main() {
  const [file, ...flags] = process.argv.slice(2);
  if (!file) throw new Error("Usage: tsx scripts/import-roster.ts <roster.csv | -> [--apply] [--allow-large]");
  const text = readFileSync(file === "-" ? 0 : file, "utf8");
  if (text.length > MAX_CSV_BYTES) throw new Error("File too large.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl() }) });
  try {
    const season = await db.season.findFirst({ where: { isActive: true } });
    if (!season) throw new Error("No active season.");
    const subteams = await db.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, select: { name: true } });
    const { rows, errors } = readRoster(text, { subteamNames: subteams.map((s) => s.name), emailDomains: rosterEmailDomains(), foodOptions: await loadFoodOptions(db) });
    if (errors.length) {
      for (const e of errors) console.error(`Line ${e.line}: ${e.message}`);
      process.exitCode = 1;
      return;
    }
    const d = await previewRoster(db, season.id, rows);
    console.log(`Season: ${season.name}`);
    console.log(`Add ${d.add.length}, change ${d.update.length}, back ${d.reactivate.length}, deactivate ${d.deactivate.length}, unchanged ${d.unchanged}`);
    for (const p of d.deactivate) console.log(`  deactivate: ${p.displayName}`);
    if (!flags.includes("--apply")) {
      console.log("Preview only. Run again with --apply to make these changes.");
      return;
    }
    // A file that deactivates a large part of the roster needs --allow-large as well.
    console.log(await applyRoster(db, { seasonId: season.id, rows, actor: { id: null }, allowLargeDeactivation: flags.includes("--allow-large") }));
  } catch (e) {
    if (e instanceof RosterRefusal) {
      console.error(e.message);
      process.exitCode = 1;
    } else throw e;
  } finally {
    await db.$disconnect();
  }
}

main();
