import "server-only";
import { prisma } from "@/lib/db";
import { formatDateOnly } from "@/lib/dates";
import { coverageByShift, type CoverageSignup } from "@/lib/rules/coverage";
import type { RuleShift } from "@/lib/rules/types";

/**
 * Shifts in a date range with their coverage. Every view that shows a shift uses this, so
 * the two-mentor flag is computed one way everywhere. Returns no names: rosters are loaded
 * separately, only where the viewer may see them.
 */
export async function loadCoverage(seasonId: string, from: Date, to: Date, minMentorsPerShift: number) {
  const shifts = await prisma.shift.findMany({
    where: { seasonId, localDate: { gte: from, lte: to } },
    orderBy: [{ startsAt: "asc" }, { name: "asc" }],
  });
  const signups = await prisma.signup.findMany({
    where: { shiftId: { in: shifts.filter((s) => s.type === "WORK_SHIFT").map((s) => s.id) } },
    select: { personId: true, shiftId: true, subteamId: true, status: true, person: { select: { kind: true, active: true } } },
  });
  const ruleShifts: RuleShift[] = shifts.map((s) => ({ id: s.id, localDate: formatDateOnly(s.localDate), type: s.type, status: s.status }));
  const ruleSignups: CoverageSignup[] = signups.map((s) => ({
    personId: s.personId,
    personKind: s.person.kind,
    personActive: s.person.active,
    shiftId: s.shiftId,
    subteamId: s.subteamId,
    status: s.status,
  }));
  return { shifts, ruleShifts, ruleSignups, coverage: coverageByShift(ruleShifts, ruleSignups, minMentorsPerShift) };
}
