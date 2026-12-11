/**
 * Meal headcounts: for each date and meal, the people signed up for any open work
 * shift that day serving that meal, each counted once (someone on the Saturday morning and
 * afternoon shifts is one lunch). Ids and counts only: no names come in or leave. Pure.
 */
import type { CoverageSignup } from "./coverage";
import { counts, countsAsShift } from "./types";

export type Meal = "LUNCH" | "DINNER";

export const MEAL_LABEL: Record<Meal, string> = { LUNCH: "Lunch (12:00)", DINNER: "Dinner (5:00)" };

export interface MealShift {
  id: string;
  localDate: string;
  status: "OPEN" | "CANCELLED";
  meals: Meal[];
}

export interface MealCount {
  members: number;
  mentors: number;
  total: number;
}

/**
 * Who eats each meal: by date, then meal, the people signed up for an open shift serving it,
 * each once, with their kind. For the one-day view; mealCounts reduces it to numbers.
 */
export function mealPeople(shifts: MealShift[], signups: CoverageSignup[]): Map<string, Map<Meal, Map<string, CoverageSignup["personKind"]>>> {
  const people = new Map<string, Map<Meal, Map<string, CoverageSignup["personKind"]>>>();
  const byShift = new Map<string, CoverageSignup[]>();
  for (const s of signups) if (counts(s)) byShift.set(s.shiftId, [...(byShift.get(s.shiftId) ?? []), s]);

  for (const sh of shifts) {
    if (!countsAsShift(sh) || sh.meals.length === 0) continue;
    const day = people.get(sh.localDate) ?? new Map();
    people.set(sh.localDate, day);
    for (const meal of sh.meals) {
      const who = day.get(meal) ?? new Map<string, CoverageSignup["personKind"]>();
      day.set(meal, who);
      for (const s of byShift.get(sh.id) ?? []) who.set(s.personId, s.personKind);
    }
  }
  return people;
}

export function mealCounts(shifts: MealShift[], signups: CoverageSignup[]): Map<string, Partial<Record<Meal, MealCount>>> {
  const out = new Map<string, Partial<Record<Meal, MealCount>>>();
  for (const [date, day] of mealPeople(shifts, signups)) {
    const entry: Partial<Record<Meal, MealCount>> = {};
    for (const [meal, who] of day) {
      const kinds = [...who.values()];
      const members = kinds.filter((k) => k === "MEMBER").length;
      const mentors = kinds.filter((k) => k === "MENTOR").length;
      entry[meal] = { members, mentors, total: members + mentors };
    }
    out.set(date, entry);
  }
  return out;
}

/**
 * Who is providing a meal: free text a meal coordinator types ("Smith family", "Pizza from
 * Mario's"), never a person on the roster. Trimmed, inner spaces collapsed, at most 100
 * characters. Blank means "nobody yet" and clears it.
 */
export const PROVIDER_MAX = 100;

export function cleanProvider(v: unknown): { ok: true; provider: string | null } | { ok: false; message: string } {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if (s.length > PROVIDER_MAX) return { ok: false, message: `Provided by: ${PROVIDER_MAX} characters at most.` };
  return { ok: true, provider: s === "" ? null : s };
}
