/**
 * Per-shift coverage: mentors, members and HQ total, overall and by subteam.
 * A person counts once per shift, and once under each subteam their signup is for. Only
 * planned or attended signups of active people count. Pure.
 */
import { counts, countsAsShift, type RuleShift, type SignupStatus } from "./types";

export interface CoverageSignup {
  personId: string;
  personKind: "MEMBER" | "MENTOR" | "VOLUNTEER";
  personActive: boolean;
  shiftId: string;
  /** The signup's first subteam. */
  subteamId: string;
  /** Other subteams the signup also counts under. */
  otherSubteamIds?: string[];
  status: SignupStatus;
}

export interface Coverage {
  mentors: number;
  members: number;
  total: number;
  bySubteam: Record<string, { mentors: number; members: number }>;
  shortOfMentors: boolean;
}

export function coverageOf(
  shift: RuleShift,
  signups: CoverageSignup[],
  minMentorsPerShift: number,
): Coverage {
  const here = signups.filter((s) => s.shiftId === shift.id && counts(s));
  const seen = new Set<string>();
  const c: Coverage = { mentors: 0, members: 0, total: 0, bySubteam: {}, shortOfMentors: false };
  for (const s of here) {
    if (seen.has(s.personId)) continue; // one signup per person per shift; be safe anyway
    seen.add(s.personId);
    const under = new Set([s.subteamId, ...(s.otherSubteamIds ?? [])]);
    const bs = [...under].map((id) => (c.bySubteam[id] ??= { mentors: 0, members: 0 }));
    if (s.personKind === "MENTOR") {
      c.mentors++;
      for (const b of bs) b.mentors++;
    } else if (s.personKind === "MEMBER") {
      c.members++;
      for (const b of bs) b.members++;
    }
  }
  c.total = c.mentors + c.members;
  c.shortOfMentors = countsAsShift(shift) && c.mentors < minMentorsPerShift;
  return c;
}

/** Coverage for many shifts at once, keyed by shift id. */
export function coverageByShift(shifts: RuleShift[], signups: CoverageSignup[], minMentorsPerShift: number) {
  const byShift = new Map<string, CoverageSignup[]>();
  for (const s of signups) byShift.set(s.shiftId, [...(byShift.get(s.shiftId) ?? []), s]);
  return new Map(shifts.map((sh) => [sh.id, coverageOf(sh, byShift.get(sh.id) ?? [], minMentorsPerShift)]));
}
