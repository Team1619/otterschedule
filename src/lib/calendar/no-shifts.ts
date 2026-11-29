/**
 * How a day's special date shows on the Calendar's week view and on Sign up (requirements
 * doc, "Days with no shifts" and Calendar: "special dates labelled"). Pure.
 * - A No meeting date with a label, such as a competition, reads "No shifts – <label>" on
 *   every day of the block; any other day without shifts reads "No shifts".
 * - A day that lists shifts carries its special date's label next to the date instead: a
 *   full day ("Spring break"), or a No meeting day that still lists a cancelled or one-off
 *   shift.
 */
export interface DayMarker {
  type: "NO_MEETING" | "FULL_DAY";
  label: string;
}

export function noShiftsText(marker: DayMarker | undefined): string {
  const label = marker?.type === "NO_MEETING" ? marker.label.trim() : "";
  return label ? `No shifts – ${label}` : "No shifts";
}

/** The label to show beside the date, or null. Never repeats what noShiftsText already says. */
export function dayLabel(marker: DayMarker | undefined, shiftsListed: number): string | null {
  const label = marker?.label.trim();
  if (!marker || !label) return null;
  if (marker.type === "NO_MEETING" && shiftsListed === 0) return null;
  return label;
}

/** No meeting and full-day markers, keyed by YYYY-MM-DD. Exceptions are shifts, not markers. */
export function dayMarkers(specialDates: { date: Date; type: string; label: string }[]): Map<string, DayMarker> {
  const out = new Map<string, DayMarker>();
  for (const s of specialDates) {
    if (s.type === "NO_MEETING" || s.type === "FULL_DAY") out.set(s.date.toISOString().slice(0, 10), { type: s.type, label: s.label });
  }
  return out;
}
