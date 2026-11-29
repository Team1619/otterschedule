/**
 * Creates a season from a season config file (src/lib/season-config.ts): the season, its
 * subteams, shift templates and special dates, then generates the shifts. No people. Safe in
 * production, and safe to re-run: it leaves anything that already exists alone. Used by the
 * dev seed and by `npm run setup:season` on the server.
 */
import type { PrismaClient } from "../src/generated/prisma/client";
import { applyGeneration } from "../src/lib/calendar/apply";
import { seasonRow, specialDateRows, subteamRows, type SeasonConfig } from "../src/lib/season-config";

export async function setupSeason(db: PrismaClient, config: SeasonConfig, { activate = true } = {}) {
  const existing = await db.season.findUnique({ where: { name: config.name } });
  const season =
    existing ??
    (await db.$transaction(async (tx) => {
      // One active season at a time: a new active season replaces the old one.
      if (activate) await tx.season.updateMany({ where: { isActive: true }, data: { isActive: false } });
      return tx.season.create({ data: { ...seasonRow(config), isActive: activate } });
    }));
  for (const s of subteamRows(config)) {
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
    await db.shiftTemplate.createMany({ data: config.templates.map((t) => ({ ...t, seasonId: season.id })) });
  }
  if (specials === 0) {
    await db.specialDate.createMany({
      data: specialDateRows(config).map((d) => ({ ...d, date: new Date(`${d.date}T00:00:00Z`), seasonId: season.id })),
    });
  }
  // Generate shifts only into an empty calendar; afterwards changes go through Apply.
  const generated = shifts === 0 ? await applyGeneration(db, season.id, null) : null;
  return { season, created: { season: !existing, templates: templates === 0, specialDates: specials === 0 }, generated };
}
