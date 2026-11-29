import { describe, expect, it } from "vitest";
import { expandSpecialDates } from "../../../prisma/seed-data";
import { dayLabel, dayMarkers, noShiftsText } from "./no-shifts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const markers = dayMarkers([
  ...expandSpecialDates().map((s) => ({ ...s, date: d(s.date) })),
  { date: d("2027-04-08"), type: "EXCEPTION", label: "Pit crew prep" },
]);

describe("days with no shifts", () => {
  it("competition days read the competition's name on every day of the block", () => {
    for (const day of ["2027-03-02", "2027-03-06", "2027-03-08"]) expect(noShiftsText(markers.get(day))).toBe("No shifts – Lake Superior Regional");
    for (const day of ["2027-04-07", "2027-04-10"]) expect(noShiftsText(markers.get(day))).toBe("No shifts – Denver Regional");
    for (const day of ["2027-04-27", "2027-05-02"]) expect(noShiftsText(markers.get(day))).toBe("No shifts – World Championship");
  });

  it("other days without shifts read plain No shifts: Wednesdays and Mon May 3", () => {
    expect(noShiftsText(markers.get("2027-01-20"))).toBe("No shifts");
    expect(markers.get("2027-05-03")).toEqual({ type: "NO_MEETING", label: "" });
    expect(noShiftsText(markers.get("2027-05-03"))).toBe("No shifts");
    expect(noShiftsText({ type: "NO_MEETING", label: "  " })).toBe("No shifts");
    // A full day that somehow lists nothing is not a competition day.
    expect(noShiftsText({ type: "FULL_DAY", label: "Spring break" })).toBe("No shifts");
  });
});

describe("special dates are labelled beside the date", () => {
  it("full days carry their label", () => {
    expect(dayLabel(markers.get("2027-01-18"), 3)).toBe("Martin Luther King Jr. Day");
    expect(dayLabel(markers.get("2027-03-17"), 3)).toBe("Spring break");
    expect(dayLabel(markers.get("2027-04-26"), 3)).toBe("Non-student contact day; last meeting before Worlds");
  });

  it("an empty competition day says it once, in the No shifts line", () => {
    expect(dayLabel(markers.get("2027-03-04"), 0)).toBeNull();
  });

  it("a competition day that still lists a cancelled or one-off shift carries the label", () => {
    expect(dayLabel(markers.get("2027-04-08"), 1)).toBe("Denver Regional"); // the exception is a shift, not the marker
  });

  it("ordinary days and unlabelled dates have none", () => {
    expect(dayLabel(markers.get("2027-01-20"), 0)).toBeNull();
    expect(dayLabel(markers.get("2027-01-21"), 1)).toBeNull();
    expect(dayLabel(markers.get("2027-05-03"), 0)).toBeNull();
  });
});
