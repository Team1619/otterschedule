/**
 * Skill gap: a required skill held by nobody
 * signed up for the shift (any subteam, members and mentors; active people's planned or
 * attended signups). Pure.
 */
import { counts, countsAsShift, type RuleShift } from "./types";
import type { CoverageSignup } from "./coverage";

export function skillGaps(
  shift: RuleShift,
  signups: CoverageSignup[],
  requiredSkills: string[],
  holders: Map<string, Set<string>>, // skill -> person ids
): string[] {
  if (!countsAsShift(shift) || requiredSkills.length === 0) return [];
  const here = new Set(signups.filter((s) => s.shiftId === shift.id && counts(s)).map((s) => s.personId));
  return requiredSkills.filter((skill) => ![...(holders.get(skill) ?? [])].some((p) => here.has(p)));
}
