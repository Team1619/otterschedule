import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { installDevClock } from "../src/lib/dev-clock";
import { setupSeason } from "./season-setup";
import { buildRoster, DEV_ADMIN, EXAMPLE_SEASON_CONFIG, SUBTEAMS } from "./seed-data";

/** Development seed: the season and calendar, plus the fake roster. Never in production. */
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

async function main() {
  // The season generator only makes shifts that have not started, so seed on the dev clock too.
  installDevClock();
  // Fake people must never be written into a production database.
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed fake data when NODE_ENV=production. Use `npm run setup:season -- <season.json>` instead.");
  }
  const { season, generated } = await setupSeason(prisma, EXAMPLE_SEASON_CONFIG);
  console.log("Seed: season ready", generated ? { generated } : "(shifts already present)");

  if ((await prisma.person.count()) > 0) {
    console.log("Seed: people already present, skipping roster.");
    // Databases seeded before the admin role existed get the fake admin.
    const { memberships: _m, ...admin } = DEV_ADMIN;
    await prisma.person.upsert({ where: { email: admin.email }, update: {}, create: { ...admin, rosterName: admin.displayName, onboarded: true } });
    return;
  }
  const subteamIds = new Map(
    (await prisma.subteam.findMany({ where: { seasonId: season.id } })).map((s) => [s.name, s.id]),
  );
  const roster = buildRoster();
  await prisma.$transaction(
    roster.map(({ memberships, approvedBy, ...p }) =>
      prisma.person.create({
        data: {
          ...p,
          rosterName: p.displayName,
          // The fake roster is set up already; onboarding is for real first sign-ins.
          onboarded: true,
          approvedBy,
          approvedAt: approvedBy ? new Date("2026-11-01T00:00:00Z") : null,
          memberships: {
            create: memberships.map((m) => ({ subteamId: subteamIds.get(m.subteam)!, isPrimary: m.isPrimary, role: m.role })),
          },
        },
      }),
    ),
  );
  const counts = roster.reduce<Record<string, number>>((acc, p) => {
    const key = p.isPlanner ? "planners" : p.kind.toLowerCase() + "s";
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
  console.log(`Seed: ${season.name}, ${SUBTEAMS.length} subteams, people:`, counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
