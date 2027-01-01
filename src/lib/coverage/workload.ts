import "server-only";
import { prisma } from "@/lib/db";
import { formatDateOnly } from "@/lib/dates";
import { warningText } from "@/lib/coverage/workload-text";
import { canSeeSeasonOf, type Viewer } from "@/lib/permissions";
import { aheadOf, limitsFor, workloadOf, type BurnoutLimits } from "@/lib/rules/workload";

type Season = { id: string; minCalendarShiftsForWeeklyCheck: number } & BurnoutLimits;

/** The active, approved people whose season this viewer may look at, by name. */
export async function peopleInView(viewer: Viewer, seasonId: string) {
  const people = await prisma.person.findMany({
    where: { active: true, pending: false, kind: { in: ["MEMBER", "MENTOR"] } },
    orderBy: { displayName: "asc" },
    select: {
      id: true,
      displayName: true,
      pronouns: true,
      kind: true,
      photo: { select: { hash: true } },
      memberships: {
        where: { subteam: { seasonId } },
        orderBy: [{ isPrimary: "desc" }, { subteam: { name: "asc" } }],
        select: { isPrimary: true, subteam: { select: { id: true, name: true } } },
      },
    },
  });
  return people.filter((p) => canSeeSeasonOf(viewer, { id: p.id, kind: p.kind, subteamIds: p.memberships.map((m) => m.subteam.id) }));
}

/** Each person's workload this season. Dates and times only: never reasons or notes. */
export async function loadWorkloads(season: Season, people: { id: string; kind: "MEMBER" | "MENTOR" | "VOLUNTEER" }[]) {
  const [shifts, signups] = await Promise.all([
    prisma.shift.findMany({
      where: { seasonId: season.id },
      orderBy: { startsAt: "asc" },
      select: { id: true, name: true, localDate: true, startLocal: true, endLocal: true, status: true },
    }),
    prisma.signup.findMany({
      where: { personId: { in: people.map((p) => p.id) }, status: { in: ["PLANNED", "ATTENDED"] }, shift: { seasonId: season.id } },
      select: { personId: true, shiftId: true, subteam: { select: { name: true } } },
    }),
  ]);
  const calendar = shifts.map((s) => ({ ...s, localDate: formatDateOnly(s.localDate) }));
  const mine = new Map(people.map((p) => [p.id, new Map<string, string>()]));
  for (const s of signups) mine.get(s.personId)!.set(s.shiftId, s.subteam.name);
  return new Map(
    people.map((p) => {
      const own = mine.get(p.id)!;
      return [
        p.id,
        {
          ...workloadOf(p.kind, new Set(own.keys()), calendar, season),
          /** Their open shifts, in order, with the subteam each is under. */
          list: calendar.filter((s) => own.has(s.id) && s.status === "OPEN").map((s) => ({ ...s, subteam: own.get(s.id)! })),
        },
      ];
    }),
  );
}

/** The people among `people` with too much ahead from `today`, and why, in a line. */
export async function worthACheckIn<P extends { id: string; kind: "MEMBER" | "MENTOR" | "VOLUNTEER" }>(season: Season, people: P[], today: string): Promise<(P & { warning: string })[]> {
  const loads = await loadWorkloads(season, people);
  return people.flatMap((p) => {
    const warning = warningText(aheadOf(loads.get(p.id)!, today), limitsFor(p.kind, season).max);
    return warning ? [{ ...p, warning }] : [];
  });
}
