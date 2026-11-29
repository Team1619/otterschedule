/**
 * Date helpers. Calendar dates ("YYYY-MM-DD") are stored as Postgres DATE, which Prisma maps
 * to a JS Date at UTC midnight; always read them with the getUTC* methods. Wall-clock times
 * ("HH:MM") are in the season's time zone (America/Denver).
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** Weekday numbers (0 = Sunday) as words, Monday first: [4, 2] -> "Tuesday or Thursday". */
export function weekdayList(days: number[], joiner = "or"): string {
  const names = [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAY_NAMES[d]);
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} ${joiner} ${names[names.length - 1]}`;
}

export function isDateOnly(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isTime(s: string): boolean {
  return TIME_RE.test(s);
}

/** "YYYY-MM-DD" -> Date at UTC midnight (the form Prisma uses for DATE columns). */
export function parseDateOnly(s: string): Date {
  if (!isDateOnly(s)) throw new Error(`Not a date: ${s}`);
  return new Date(`${s}T00:00:00Z`);
}

export function formatDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday, for a DATE value. */
export function weekdayOf(d: Date): number {
  return d.getUTCDay();
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

/** Every date from start to end inclusive. Empty if end is before start. */
export function expandDateRange(start: Date, end: Date): Date[] {
  const out: Date[] = [];
  for (let d = start; d.getTime() <= end.getTime(); d = addDays(d, 1)) out.push(d);
  return out;
}

/** Minutes since midnight for "HH:MM". */
export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

/** UTC offset of a time zone at an instant, in minutes (Denver: -420 in winter, -360 in summer). */
function offsetMinutes(timeZone: string, instant: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - instant.getTime()) / 60_000);
}

/**
 * The UTC instant of a wall-clock date and time in a time zone, e.g. ("2027-03-14", "18:00",
 * "America/Denver"). Handles daylight-saving changes. Times that do not exist on a
 * spring-forward day (02:00–02:59) resolve to the later offset.
 */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  if (!isDateOnly(date) || !isTime(time)) throw new Error(`Bad date/time: ${date} ${time}`);
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  let instant = wall - offsetMinutes(timeZone, new Date(wall)) * 60_000;
  // Re-check with the offset at the candidate instant (matters near DST changes).
  instant = wall - offsetMinutes(timeZone, new Date(instant)) * 60_000;
  return new Date(instant);
}

/** The wall-clock date ("YYYY-MM-DD") of an instant in a time zone. */
export function zonedDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    instant,
  );
}

/** "18:00" -> "6:00 pm"; "12:00" -> "12:00 pm". */
export function formatTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const suffix = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** "Sun, Jan 10, 2027" for a DATE value. */
export function formatLongDate(d: Date): string {
  return d.toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** True once an instant has passed. Shifts that have started are frozen. */
export function hasStarted(startsAt: Date, now: Date = new Date()): boolean {
  return startsAt.getTime() <= now.getTime();
}
