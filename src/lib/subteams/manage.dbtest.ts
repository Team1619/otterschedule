/** Archiving a subteam against the real database (fake data). */
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { archiveSubteam } from "./manage";

const EMAILS = ["archive.only@team1619.test", "archive.second@team1619.test"];

afterAll(async () => {
  await prisma.signup.deleteMany({ where: { person: { email: { in: EMAILS } } } });
  await prisma.person.deleteMany({ where: { email: { in: EMAILS } } });
  await prisma.subteam.deleteMany({ where: { name: "Archive Test" } });
  await prisma.$disconnect();
});

describe("archiving a subteam", () => {
  it("removes its members, gives a new primary, and moves or drops upcoming signups", async () => {
    const season = await prisma.season.findFirstOrThrow({ where: { isActive: true } });
    const other = await prisma.subteam.findFirstOrThrow({ where: { seasonId: season.id, archivedAt: null }, orderBy: { name: "asc" } });
    const doomed = await prisma.subteam.create({ data: { seasonId: season.id, name: "Archive Test", calendarToken: "archive-test-token-0000000000000000000000000" } });
    const only = await prisma.person.create({ data: { email: EMAILS[0], displayName: "Only Here", rosterName: "Only Here", kind: "MEMBER", onboarded: true } });
    const second = await prisma.person.create({ data: { email: EMAILS[1], displayName: "Also Elsewhere", rosterName: "Also Elsewhere", kind: "MEMBER", onboarded: true } });
    await prisma.subteamMembership.createMany({
      data: [
        { personId: only.id, subteamId: doomed.id, isPrimary: true },
        { personId: second.id, subteamId: doomed.id, isPrimary: true },
        { personId: second.id, subteamId: other.id, isPrimary: false },
      ],
    });
    const future = await prisma.shift.findFirstOrThrow({ where: { seasonId: season.id, status: "OPEN", startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" } });
    for (const p of [only, second]) {
      await prisma.signup.create({ data: { personId: p.id, shiftId: future.id, subteamId: doomed.id, createdById: p.id } });
    }

    const r = await prisma.$transaction((tx) => archiveSubteam(tx, doomed.id));
    expect(r).toEqual({ members: 2, moved: 1, dropped: 1 });

    const after = await prisma.subteam.findUniqueOrThrow({ where: { id: doomed.id } });
    expect(after.archivedAt).not.toBeNull();
    expect(after.calendarToken).toBeNull();
    expect(await prisma.subteamMembership.count({ where: { subteamId: doomed.id } })).toBe(0);
    expect(await prisma.subteamMembership.findFirstOrThrow({ where: { personId: second.id } })).toMatchObject({ subteamId: other.id, isPrimary: true });
    const signups = await prisma.signup.findMany({ where: { shiftId: future.id, personId: { in: [only.id, second.id] } }, select: { personId: true, subteamId: true, status: true } });
    expect(signups.find((s) => s.personId === second.id)).toMatchObject({ subteamId: other.id, status: "PLANNED" });
    expect(signups.find((s) => s.personId === only.id)).toMatchObject({ subteamId: doomed.id, status: "DROPPED" });
  });
});
