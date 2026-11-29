import type { Prisma } from "@/generated/prisma/client";

/** A subteam's name: one line, 1 to 60 characters. Pure. */
export function cleanSubteamName(v: unknown): { ok: true; name: string } | { ok: false; message: string } {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "";
  if (!s) return { ok: false, message: "Name: required." };
  if (s.length > 60) return { ok: false, message: "Name: 60 characters at most." };
  return { ok: true, name: s };
}

export interface ArchiveResult {
  members: number;
  moved: number;
  dropped: number;
}

/**
 * Archives a subteam. Everyone leaves it; someone whose primary subteam it was gets their next
 * subteam (by name) as primary. Upcoming signups under it move to each person's primary
 * subteam, or are dropped for someone left with no subteam. Its calendar feed stops. Past
 * signups stay as history. Call inside a transaction.
 */
export async function archiveSubteam(tx: Prisma.TransactionClient, subteamId: string, now = new Date()): Promise<ArchiveResult> {
  const members = await tx.subteamMembership.findMany({ where: { subteamId }, select: { personId: true, isPrimary: true } });
  const subteam = await tx.subteam.findUniqueOrThrow({ where: { id: subteamId }, select: { seasonId: true } });
  await tx.subteamMembership.deleteMany({ where: { subteamId } });
  let moved = 0;
  let dropped = 0;
  for (const m of members) {
    const others = await tx.subteamMembership.findMany({
      where: { personId: m.personId, subteam: { seasonId: subteam.seasonId, archivedAt: null } },
      orderBy: [{ isPrimary: "desc" }, { subteam: { name: "asc" } }],
    });
    const primary = others[0] ?? null;
    if (primary && !primary.isPrimary) await tx.subteamMembership.update({ where: { id: primary.id }, data: { isPrimary: true } });
    const upcoming = { personId: m.personId, subteamId, status: "PLANNED" as const, shift: { startsAt: { gt: now } } };
    if (primary) moved += (await tx.signup.updateMany({ where: upcoming, data: { subteamId: primary.subteamId } })).count;
    else dropped += (await tx.signup.updateMany({ where: upcoming, data: { status: "DROPPED", reasonNote: "Subteam archived", droppedAt: now } })).count;
  }
  await tx.subteam.update({ where: { id: subteamId }, data: { archivedAt: now, calendarToken: null, calendarTokenAt: null } });
  return { members: members.length, moved, dropped };
}
