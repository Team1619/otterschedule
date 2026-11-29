/**
 * The personal season map at the top of the Calendar. Pure. One row per week, Monday to Sunday, from the week of the season's first day
 * to the week of its last. Each day has three zones (morning, afternoon, evening), filled
 * where the viewer is signed up. Only the viewer's own shifts: no coverage of any kind.
 *
 * Day kinds:
 * - OUTSIDE: before the season's first day or after its last;
 * - FULL_DAY: a full-day special date (holidays, spring break);
 * - COMPETITION: a No meeting date with a label (the "No shifts – <name>" rule);
 * - NO_MEETING: an unlabelled No meeting date, or a season day with no shifts (Wednesdays);
 * - MEETING: any other season day.
 */
import { addDays, formatDateOnly } from "@/lib/dates";
import type { DayMarker } from "./no-shifts";
import { mondayOf } from "./weeks";

export type Zone = "M" | "A" | "E";
export type MapDayKind = "OUTSIDE" | "MEETING" | "FULL_DAY" | "NO_MEETING" | "COMPETITION";

export interface MapDay {
  date: string;
  kind: MapDayKind;
  zones: Record<Zone, boolean>;
  today: boolean;
}

export interface MapBand {
  label: string;
  /** Columns 1 (Monday) to 7 (Sunday), inclusive. */
  from: number;
  to: number;
  /** Only one segment of each competition carries its name: the longest (first on a tie). */
  showLabel: boolean;
}

export interface MapNote {
  label: "Kickoff" | "Last meeting";
  column: number;
}

export interface MapWeek {
  monday: string;
  days: MapDay[];
  bands: MapBand[];
  notes: MapNote[];
}

/** The zone of a shift: its code, or failing that its start time. */
export function zoneOf(shift: { code: Zone | null; startLocal: string }): Zone {
  if (shift.code) return shift.code;
  const hour = Number(shift.startLocal.slice(0, 2));
  return hour < 12 ? "M" : hour < 17 ? "A" : "E";
}

export function seasonMap(input: {
  season: { startDate: Date; endDate: Date; kickoff: Date };
  /** Dates (YYYY-MM-DD) with at least one open work shift (a day of cancelled shifts has no meeting). */
  shiftDates: Set<string>;
  markers: Map<string, DayMarker>;
  /** The viewer's own active signups on open shifts. */
  mine: { localDate: string; code: Zone | null; startLocal: string }[];
  today: string;
}): MapWeek[] {
  const { season, shiftDates, markers, mine, today } = input;
  const start = formatDateOnly(season.startDate);
  const end = formatDateOnly(season.endDate);
  const kickoff = formatDateOnly(season.kickoff);
  const filled = new Set(mine.map((s) => `${s.localDate}:${zoneOf(s)}`));

  const kindOf = (date: string): MapDayKind => {
    if (date < start || date > end) return "OUTSIDE";
    const m = markers.get(date);
    if (m?.type === "FULL_DAY") return "FULL_DAY";
    if (m?.type === "NO_MEETING") return m.label.trim() ? "COMPETITION" : "NO_MEETING";
    return shiftDates.has(date) ? "MEETING" : "NO_MEETING";
  };

  const weeks: MapWeek[] = [];
  for (let mon = mondayOf(season.startDate); mon <= season.endDate; mon = addDays(mon, 7)) {
    const days: MapDay[] = Array.from({ length: 7 }, (_, i) => {
      const date = formatDateOnly(addDays(mon, i));
      return {
        date,
        kind: kindOf(date),
        zones: { M: filled.has(`${date}:M`), A: filled.has(`${date}:A`), E: filled.has(`${date}:E`) },
        today: date === today,
      };
    });
    const bands: MapBand[] = [];
    days.forEach((d, i) => {
      if (d.kind !== "COMPETITION") return;
      const label = markers.get(d.date)!.label.trim();
      const last = bands.at(-1);
      if (last && last.label === label && last.to === i) last.to = i + 1;
      else bands.push({ label, from: i + 1, to: i + 1, showLabel: false });
    });
    const notes: MapNote[] = [];
    days.forEach((d, i) => {
      if (d.date === kickoff) notes.push({ label: "Kickoff", column: i + 1 });
      if (d.date === end) notes.push({ label: "Last meeting", column: i + 1 });
    });
    weeks.push({ monday: formatDateOnly(mon), days, bands, notes });
  }

  // Name each competition once, on its longest segment.
  const best = new Map<string, MapBand>();
  for (const b of weeks.flatMap((w) => w.bands)) {
    const cur = best.get(b.label);
    if (!cur || b.to - b.from > cur.to - cur.from) best.set(b.label, b);
  }
  for (const b of best.values()) b.showLabel = true;
  return weeks;
}
