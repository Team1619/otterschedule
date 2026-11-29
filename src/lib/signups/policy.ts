/**
 * What blocks a signup change.
 * Pure: plain data in, a refusal message or null out.
 *  - one signup per person per shift;
 *  - no signup on cancelled or started shifts, and none on leads meetings;
 *  - volunteers never sign up;
 *  - a signup is under one of the person's own subteams, in the shift's season.
 * "People edit only their own signups" is enforced by the actions, which take the person
 * from the session, never from the form.
 */

export interface PolicyShift {
  type: "WORK_SHIFT" | "LEADS_MEETING";
  status: "OPEN" | "CANCELLED";
  seasonId: string;
  startsAt: Date;
}

export interface PolicyPerson {
  kind: "MEMBER" | "MENTOR" | "VOLUNTEER";
  active: boolean;
  /** Subteam ids the person belongs to, with each subteam's season. */
  subteams: { id: string; seasonId: string }[];
}

export function refuseShift(shift: PolicyShift, now: Date): string | null {
  if (shift.type === "LEADS_MEETING") return "Nobody signs up for leads meetings.";
  if (shift.status === "CANCELLED") return "This shift is cancelled.";
  if (shift.startsAt.getTime() <= now.getTime()) return "This shift has already started.";
  return null;
}

export function refuseSignup(
  person: PolicyPerson,
  shift: PolicyShift,
  subteamId: string,
  existingStatus: "PLANNED" | "DROPPED" | "ATTENDED" | "NO_SHOW" | null,
  now: Date,
): string | null {
  if (!person.active) return "Only active roster members can sign up.";
  if (person.kind === "VOLUNTEER") return "Volunteers don't sign up for shifts.";
  const shiftProblem = refuseShift(shift, now);
  if (shiftProblem) return shiftProblem;
  if (!person.subteams.some((s) => s.id === subteamId && s.seasonId === shift.seasonId)) {
    return "Pick one of your own subteams.";
  }
  if (existingStatus && existingStatus !== "DROPPED") return "Already signed up for this shift.";
  return null;
}

export const REASONS = ["SICK", "LATE", "CONFLICT"] as const;
export type Reason = (typeof REASONS)[number];
export const REASON_LABEL: Record<Reason, string> = { SICK: "Sick", LATE: "Running late", CONFLICT: "Conflict" };

export function parseReason(v: unknown): Reason | null {
  return REASONS.includes(v as Reason) ? (v as Reason) : null;
}

export function cleanNote(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().slice(0, 200) : "";
  return s === "" ? null : s;
}
