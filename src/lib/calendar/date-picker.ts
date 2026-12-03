/**
 * The week picker's calendar logic, on ISO dates (YYYY-MM-DD). Pure, so the client component
 * stays thin and every rule here is unit-tested.
 */
import { addDays, formatDateOnly, parseDateOnly } from "@/lib/dates";
import { addMonths, mondayOf, monthGrid } from "./weeks";

export interface Bounds {
  /** First and last day that can be picked: the season's. */
  min: string;
  max: string;
}

const d = parseDateOnly;
const iso = formatDateOnly;

/** The first of the month containing this date, as YYYY-MM-01. */
export const monthOf = (date: string) => `${date.slice(0, 7)}-01`;

/** Every month the bounds touch, first to last, as YYYY-MM-01. */
export function pickerMonths(b: Bounds): string[] {
  const out: string[] = [];
  for (let m = d(monthOf(b.min)); iso(m) <= b.max; m = addMonths(m, 1)) out.push(iso(m));
  return out;
}

export const inBounds = (date: string, b: Bounds) => date >= b.min && date <= b.max;
export const clamp = (date: string, b: Bounds) => (date < b.min ? b.min : date > b.max ? b.max : date);

/**
 * A month's grid, Monday first: one row per week, `null` for the days of the neighbouring
 * months (left blank, as in Material's date picker).
 */
export function pickerGrid(month: string): (string | null)[][] {
  const m = month.slice(0, 7);
  return monthGrid(d(month)).map((week) => week.map((day) => (iso(day).startsWith(m) ? iso(day) : null)));
}

/** The Monday of the week a date is in: where picking it goes. */
export const weekOfDate = (date: string) => iso(mondayOf(d(date)));

export type MoveKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "Home" | "End" | "PageUp" | "PageDown";
export const MOVE_KEYS: readonly string[] = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];

/**
 * Where a key moves the focused day, kept inside the bounds: arrows by a day or a week, Home and
 * End to the week's Monday and Sunday, Page Up and Page Down by a month (the same day, or the
 * month's last when it is shorter).
 */
export function moveFocus(date: string, key: MoveKey, b: Bounds): string {
  const day = d(date);
  const weekday = (day.getUTCDay() + 6) % 7; // Monday 0
  const byMonth = (n: number) => {
    const first = addMonths(day, n);
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day.getUTCDate(), last)));
  };
  const next = {
    ArrowLeft: addDays(day, -1),
    ArrowRight: addDays(day, 1),
    ArrowUp: addDays(day, -7),
    ArrowDown: addDays(day, 7),
    Home: addDays(day, -weekday),
    End: addDays(day, 6 - weekday),
    PageUp: byMonth(-1),
    PageDown: byMonth(1),
  }[key];
  return clamp(iso(next), b);
}

/** The day a picker opens on: the shown week's first day in the bounds. */
export function startDay(week: string, b: Bounds): string {
  const mon = d(week);
  for (let i = 0; i < 7; i++) {
    const day = iso(addDays(mon, i));
    if (inBounds(day, b)) return day;
  }
  return clamp(week, b);
}

/** A day's full name for screen readers: "Saturday, January 9, signed up, today". */
export function dayName(date: string, marks: { signedUp: boolean; today: boolean; selectedWeek: boolean; outside: boolean }): string {
  const name = d(date).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
  return [
    name,
    marks.signedUp && "signed up",
    marks.today && "today",
    marks.selectedWeek && "the week shown",
    marks.outside && "outside the season",
  ]
    .filter(Boolean)
    .join(", ");
}

/** "January 2027". */
export const monthName = (month: string) => d(month).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
