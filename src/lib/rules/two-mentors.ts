/**
 * Two mentors present: count mentor signups, any subteam,
 * on one shift. A mentor counts once per shift. Work shifts only;
 * cancelled shifts are not flagged.
 */
import { counts, countsAsShift, type RuleShift, type RuleSignup, type Thresholds, type Warning } from "./types";

export function mentorCount(shiftId: string, signups: RuleSignup[]): number {
  return new Set(
    signups.filter((s) => s.shiftId === shiftId && s.personKind === "MENTOR" && counts(s)).map((s) => s.personId),
  ).size;
}

export function twoMentorWarning(
  shift: RuleShift,
  signups: RuleSignup[],
  t: Pick<Thresholds, "minMentorsPerShift">,
): Warning | null {
  if (!countsAsShift(shift)) return null;
  const n = mentorCount(shift.id, signups);
  if (n >= t.minMentorsPerShift) return null;
  return {
    rule: "TWO_MENTORS",
    scope: shift.id,
    shortBy: t.minMentorsPerShift - n,
    message: `Fewer than ${t.minMentorsPerShift} mentors signed up (${n}).`,
  };
}
