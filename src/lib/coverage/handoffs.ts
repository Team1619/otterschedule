import "server-only";
import { byWeek, shortDate } from "@/lib/coverage/by-week";
import { loadCoverage } from "@/lib/coverage/load";
import { formatDateOnly, formatTime, hasStarted } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { counts } from "@/lib/rules/types";
import { handoffsOf, type Handoff } from "@/lib/rules/handoffs";

type Season = { id: string; startDate: Date; endDate: Date; minMentorsPerShift: number };

/** A subteam's handoffs across the season, with who (members only) is on each shift. */
export async function loadHandoffs(season: Season, subteamId: string) {
  const loaded = await loadCoverage(season.id, season.startDate, season.endDate, season.minMentorsPerShift);
  const shifts = loaded.shifts.map((s) => ({
    id: s.id,
    name: s.name,
    localDate: formatDateOnly(s.localDate),
    startLocal: s.startLocal,
    endLocal: s.endLocal,
    startsAt: s.startsAt,
    status: s.status,
  }));
  const on = new Map<string, Set<string>>();
  for (const s of loaded.ruleSignups) {
    if (s.subteamId === subteamId && s.personKind === "MEMBER" && counts(s)) on.set(s.shiftId, (on.get(s.shiftId) ?? new Set()).add(s.personId));
  }
  const rows = await prisma.person.findMany({
    where: { id: { in: [...new Set([...on.values()].flatMap((ids) => [...ids]))] } },
    select: { id: true, displayName: true, memberships: { where: { subteam: { seasonId: season.id } }, select: { subteamId: true } } },
  });
  const people = new Map(rows.map((p) => [p.id, { id: p.id, displayName: p.displayName, subteamIds: p.memberships.map((m) => m.subteamId) }]));
  return { shifts, on, people, coverage: loaded.coverage, handoffs: handoffsOf(subteamId, shifts, loaded.ruleSignups) };
}

/** Handoffs still ahead that nobody carries over, by week of the shift coming in. */
export function gapsByWeek<S extends Handoff["to"] & { startsAt: Date }>(handoffs: Handoff<S>[], now = new Date()) {
  return byWeek(
    handoffs.filter((h) => h.state === "GAP" && !hasStarted(h.to.startsAt, now)),
    (h) => h.to.localDate,
  );
}

/** "Tue, Jan 19, 6:00 pm". */
export const shiftLabel = (s: { localDate: string; startLocal: string }) => `${shortDate(s.localDate)}, ${formatTime(s.startLocal)}`;
