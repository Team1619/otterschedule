/**
 * Lead-facing checks for one subteam.
 * Pure.
 */
import { counts, countsAsShift, type RuleShift } from "./types";
import type { CoverageSignup } from "./coverage";

export interface SubteamMember {
  personId: string;
  kind: "MEMBER" | "MENTOR" | "VOLUNTEER";
  active: boolean;
  isPrimary: boolean;
  role: "NONE" | "LEAD" | "ASSISTANT_LEAD" | "LEAD_MENTOR";
}

/**
 * Handbook: "the Subteam Lead or Assistant Lead is present every meeting day". A meeting day
 * is a date with at least one open work shift. Present = signed up for any shift that day,
 * under any subteam. Returns the dates (YYYY-MM-DD) with neither present.
 */
export function daysWithoutLead(
  members: SubteamMember[],
  shifts: RuleShift[],
  signups: CoverageSignup[],
  from: string,
): string[] {
  const leads = new Set(
    members.filter((m) => m.active && (m.role === "LEAD" || m.role === "ASSISTANT_LEAD")).map((m) => m.personId),
  );
  const work = shifts.filter((s) => countsAsShift(s) && s.localDate >= from);
  const days = [...new Set(work.map((s) => s.localDate))].sort();
  const dayOf = new Map(work.map((s) => [s.id, s.localDate]));
  const present = new Set(
    signups.filter((s) => leads.has(s.personId) && counts(s) && dayOf.has(s.shiftId)).map((s) => dayOf.get(s.shiftId)!),
  );
  return days.filter((d) => !present.has(d));
}

/**
 * "Not signed up yet": active members of the subteam, members only
 * (not mentors), with no planned or attended signup anywhere in the season. Someone on two
 * subteams appears on both subteams' lists, so both leads chase them.
 */
export function notSignedUp(members: SubteamMember[], signups: CoverageSignup[]): string[] {
  const has = new Set(signups.filter((s) => counts(s)).map((s) => s.personId));
  return members
    .filter((m) => m.active && m.kind === "MEMBER" && !has.has(m.personId))
    .map((m) => m.personId);
}
