/**
 * Subteam member targets per shift. The four core subteams have a minimum, goal, optimal and cap; the others have none.
 * They count members only (not mentors), active people's planned or attended signups under
 * the subteam. Only the two-mentor rule is a safety rule: the cap warns, it never blocks. Pure.
 */
export interface MemberTargets {
  min: number;
  goal: number;
  optimal: number;
  cap: number;
}

/** A subteam's targets, or null when it has none (any field missing means none). */
export function targetsOf(s: {
  memberMin: number | null;
  memberGoal: number | null;
  memberOptimal: number | null;
  memberCap: number | null;
}): MemberTargets | null {
  if (s.memberMin == null || s.memberGoal == null || s.memberOptimal == null || s.memberCap == null) return null;
  return { min: s.memberMin, goal: s.memberGoal, optimal: s.memberOptimal, cap: s.memberCap };
}

/**
 * How a subteam's member count shows on the Coverage tab: below the minimum in amber (and
 * under Member gaps), from the minimum up to the goal plain, at the goal green, at optimal or
 * above a stronger green.
 */
export type TargetLevel = "BELOW_MIN" | "PLAIN" | "GOAL" | "OPTIMAL";

export function targetLevel(members: number, t: MemberTargets | null): TargetLevel | null {
  if (!t) return null;
  if (members < t.min) return "BELOW_MIN";
  if (members >= t.optimal) return "OPTIMAL";
  if (members >= t.goal) return "GOAL";
  return "PLAIN";
}

/** At the cap: one more member would be past it. */
export function atCap(members: number, t: MemberTargets | null): boolean {
  return !!t && members >= t.cap;
}

/** The warning a member (or planner) sees before adding one more member at the cap. */
export function capMessage(subteamName: string, members: number): string {
  return `${subteamName} already has ${members} ${members === 1 ? "member" : "members"} on this shift.`;
}

/** Validation for the planner's Subteams screen: whole numbers, minimum ≤ goal ≤ optimal ≤ cap. */
export function targetErrors(t: { min: number; goal: number; optimal: number; cap: number }): string[] {
  const errors: string[] = [];
  const all = [t.min, t.goal, t.optimal, t.cap];
  if (all.some((n) => !Number.isInteger(n) || n < 0 || n > 99)) errors.push("Targets must be whole numbers from 0 to 99.");
  else if (!(t.min <= t.goal && t.goal <= t.optimal && t.optimal <= t.cap)) {
    errors.push("Targets must go up in order: minimum ≤ goal ≤ optimal ≤ cap.");
  }
  return errors;
}
