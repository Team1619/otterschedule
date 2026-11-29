/**
 * Creates the 2026–27 season, its subteams, shift templates and special dates
 *, then generates the shifts. No people. Safe in production; does nothing
 * that already exists. Used by the dev seed and by `npm run setup:season` on the server.
 */
import type { PrismaClient } from "../src/generated/prisma/client";
import { applyGeneration } from "../src/lib/calendar/apply";
import { expandSpecialDates, SEASON, SUBTEAMS, WORK_TEMPLATES } from "./seed-data";

export async function setupSeason(db: PrismaClient) {
  const season = await db.season.upsert({ where: { name: SEASON.name }, update: {}, create: SEASON });
  for (const s of SUBTEAMS) {
    await db.subteam.upsert({
      where: { seasonId_name: { seasonId: season.id, name: s.name } },
      update: {},
      create: { ...s, seasonId: season.id },
    });
  }
  const [templates, specials, shifts] = await Promise.all([
    db.shiftTemplate.count({ where: { seasonId: season.id } }),
    db.specialDate.count({ where: { seasonId: season.id } }),
    db.shift.count({ where: { seasonId: season.id } }),
  ]);
  if (templates === 0) {
    await db.shiftTemplate.createMany({
      data: WORK_TEMPLATES.map((t) => ({ ...t, seasonId: season.id })),
    });
  }
  if (specials === 0) {
    await db.specialDate.createMany({
      data: expandSpecialDates().map((d) => ({ ...d, date: new Date(`${d.date}T00:00:00Z`), seasonId: season.id })),
    });
  }
  // Generate shifts only into an empty calendar; afterwards changes go through Apply.
  const generated = shifts === 0 ? await applyGeneration(db, season.id, null) : null;
  return { season, created: { templates: templates === 0, specialDates: specials === 0 }, generated };
}
