/**
 * Handoffs: does a subteam's work carry over from one shift to the next? When everyone on a
 * shift leaves and a brand-new group comes in, nobody can say where the work stands. Members
 * and mentors count alike: a mentor on both shifts knows it too. Warns, never blocks. Pure.
 */
import { timeToMinutes } from "@/lib/dates";
import { counts, countsAsShift } from "./types";
import type { CoverageSignup } from "./coverage";

export interface HandoffShift {
  id: string;
  localDate: string; // YYYY-MM-DD
  startLocal: string; // HH:MM
  endLocal: string;
  status: "OPEN" | "CANCELLED";
}

/**
 * - STAYS: at least one person is on both shifts.
 * - MEETS: nobody is on both, but the two shifts overlap in time, so the groups meet.
 * - GAP: nobody is on both and they never meet.
 */
export type HandoffState = "STAYS" | "MEETS" | "GAP";

export interface Handoff<S extends HandoffShift = HandoffShift> {
  from: S;
  to: S;
  state: HandoffState;
  /** Person ids: on both shifts, only on the first, only on the second. */
  staying: string[];
  leaving: string[];
  arriving: string[];
}

/** A signup that counts toward the subteam's handoffs: members and mentors, never volunteers. */
export const carriesWork = (s: CoverageSignup, subteamId: string): boolean => s.subteamId === subteamId && s.personKind !== "VOLUNTEER" && counts(s);

/** Minutes two shifts run at the same time. */
export function overlapMinutes(a: HandoffShift, b: HandoffShift): number {
  if (a.localDate !== b.localDate) return 0;
  return Math.max(0, Math.min(timeToMinutes(a.endLocal), timeToMinutes(b.endLocal)) - Math.max(timeToMinutes(a.startLocal), timeToMinutes(b.startLocal)));
}

/**
 * A subteam's handoffs, in order. `shifts` must be in time order. Shifts nobody on the subteam
 * is on are skipped: the work waits for the next one somebody is on.
 */
export function handoffsOf<S extends HandoffShift>(subteamId: string, shifts: S[], signups: CoverageSignup[]): Handoff<S>[] {
  const on = new Map<string, Set<string>>();
  for (const s of signups) {
    if (!carriesWork(s, subteamId)) continue;
    on.set(s.shiftId, (on.get(s.shiftId) ?? new Set()).add(s.personId));
  }
  const staffed = shifts.filter((s) => countsAsShift(s) && on.has(s.id));
  return staffed.slice(1).map((to, i) => {
    const from = staffed[i];
    const before = [...on.get(from.id)!];
    const after = [...on.get(to.id)!];
    const staying = before.filter((p) => on.get(to.id)!.has(p));
    return {
      from,
      to,
      state: staying.length ? "STAYS" : overlapMinutes(from, to) > 0 ? "MEETS" : "GAP",
      staying,
      leaving: before.filter((p) => !staying.includes(p)),
      arriving: after.filter((p) => !staying.includes(p)),
    };
  });
}
