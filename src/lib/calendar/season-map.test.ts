import { describe, expect, it } from "vitest";
import type { DayMarker } from "./no-shifts";
import { seasonMap, zoneOf } from "./season-map";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const season = { startDate: d("2027-01-09"), endDate: d("2027-05-04"), kickoff: d("2027-01-09") };
const markers = new Map<string, DayMarker>([
  ["2027-01-18", { type: "FULL_DAY", label: "Martin Luther King Jr. Day" }],
  ...["2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05", "2027-03-06", "2027-03-07", "2027-03-08"].map(
    (x) => [x, { type: "NO_MEETING", label: "Lake Superior Regional" }] as [string, DayMarker],
  ),
  ["2027-05-03", { type: "NO_MEETING", label: "" }],
]);
const shiftDates = new Set(["2027-01-09", "2027-01-10", "2027-01-11", "2027-01-12", "2027-01-18", "2027-05-04"]);
const map = (mine: Parameters<typeof seasonMap>[0]["mine"] = [], today = "2026-11-28") =>
  seasonMap({ season, shiftDates, markers, mine, today });
const day = (date: string, weeks = map()) => weeks.flatMap((w) => w.days).find((x) => x.date === date)!;

describe("season map", () => {
  it("one row per week, Monday to Sunday, from kickoff week (Jan 4) to the week of the last meeting (May 3–9)", () => {
    const weeks = map();
    expect(weeks[0].monday).toBe("2027-01-04");
    expect(weeks.at(-1)!.monday).toBe("2027-05-03");
    expect(weeks).toHaveLength(18);
    expect(weeks.every((w) => w.days.length === 7)).toBe(true);
  });

  it("gives each day its kind: outside, meeting, full day, no meeting, competition", () => {
    expect(day("2027-01-08").kind).toBe("OUTSIDE");
    expect(day("2027-05-05").kind).toBe("OUTSIDE");
    expect(day("2027-01-12").kind).toBe("MEETING");
    expect(day("2027-01-13").kind).toBe("NO_MEETING"); // a Wednesday: no shifts
    expect(day("2027-01-18").kind).toBe("FULL_DAY");
    expect(day("2027-03-04").kind).toBe("COMPETITION");
    expect(day("2027-05-03").kind).toBe("NO_MEETING"); // an unlabelled No meeting date
  });

  it("fills only the viewer's own zones, by code or else by start time", () => {
    const weeks = map([
      { localDate: "2027-01-09", code: "A", startLocal: "12:00" },
      { localDate: "2027-01-12", code: null, startLocal: "18:00" },
    ]);
    expect(day("2027-01-09", weeks).zones).toEqual({ M: false, A: true, E: false });
    expect(day("2027-01-12", weeks).zones).toEqual({ M: false, A: false, E: true });
    expect(day("2027-01-11", weeks).zones).toEqual({ M: false, A: false, E: false });
    expect(zoneOf({ code: null, startLocal: "09:00" })).toBe("M");
  });

  it("draws a competition as one band per week and names it once, on its longest part", () => {
    const weeks = map();
    const first = weeks.find((w) => w.monday === "2027-03-01")!;
    const second = weeks.find((w) => w.monday === "2027-03-08")!;
    expect(first.bands).toEqual([{ label: "Lake Superior Regional", from: 2, to: 7, showLabel: true }]);
    expect(second.bands).toEqual([{ label: "Lake Superior Regional", from: 1, to: 1, showLabel: false }]);
  });

  it("labels kickoff and the last meeting, and marks today", () => {
    const weeks = map([], "2027-01-12");
    expect(weeks[0].notes).toEqual([{ label: "Kickoff", column: 6 }]);
    expect(weeks.at(-1)!.notes).toEqual([{ label: "Last meeting", column: 2 }]);
    expect(weeks.flatMap((w) => w.days).filter((x) => x.today).map((x) => x.date)).toEqual(["2027-01-12"]);
  });
});
