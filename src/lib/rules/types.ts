/** Plain data the rules work on. No database types, so every rule is unit-testable. */

export interface Thresholds {
  minMentorsPerShift: number;
  minShiftsPerWeek: number;
  leadMinShiftsPerWeek: number;
  maxShiftsPerWeek: number;
  requireTueOrThu: boolean;
  minCalendarShiftsForWeeklyCheck: number;
}

/** Signup statuses that mean "this person is (or was) there". */
export const COUNTING_STATUSES = ["PLANNED", "ATTENDED"] as const;
export type SignupStatus = "PLANNED" | "DROPPED" | "ATTENDED" | "NO_SHOW";

export interface RuleShift {
  id: string;
  localDate: string; // YYYY-MM-DD
  type: "WORK_SHIFT" | "LEADS_MEETING";
  status: "OPEN" | "CANCELLED";
}

export interface RuleSignup {
  personId: string;
  personKind: "MEMBER" | "MENTOR" | "VOLUNTEER";
  /**
   * False once the person is deactivated on the roster. Their signups never count toward
   * anything, including the two-mentor rule.
   */
  personActive: boolean;
  shiftId: string;
  status: SignupStatus;
}

export interface Warning {
  rule: "TWO_MENTORS" | "WEEKLY_MINIMUM" | "TUE_OR_THU" | "WEEKLY_MAXIMUM" | "SUBTEAM_CAP";
  message: string;
  /** Mon of the week, for weekly rules; shift id, for shift rules. */
  scope: string;
  /** How far past the threshold (always > 0). An edit that raises it has made things worse. */
  shortBy: number;
}

export const counts = (s: { status: SignupStatus; personActive: boolean }) =>
  s.personActive && (s.status === "PLANNED" || s.status === "ATTENDED");
/** Only open work shifts count toward anything; leads meetings and cancelled shifts never do. */
export const countsAsShift = (s: { type: string; status: string }) => s.type === "WORK_SHIFT" && s.status === "OPEN";
