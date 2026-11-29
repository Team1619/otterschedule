import { describe, expect, it } from "vitest";
import type { CoverageSignup } from "./coverage";
import { mealCounts, type MealShift } from "./meals";

const sat = "2027-01-30";
const shifts: MealShift[] = [
  { id: "satM", localDate: sat, type: "WORK_SHIFT", status: "OPEN", meals: ["LUNCH"] },
  { id: "satA", localDate: sat, type: "WORK_SHIFT", status: "OPEN", meals: ["LUNCH"] },
  { id: "satE", localDate: sat, type: "WORK_SHIFT", status: "OPEN", meals: ["DINNER"] },
  { id: "sunA", localDate: "2027-01-31", type: "WORK_SHIFT", status: "OPEN", meals: [] },
  { id: "sunE", localDate: "2027-01-31", type: "WORK_SHIFT", status: "CANCELLED", meals: ["DINNER"] },
];
const su = (personId: string, shiftId: string, kind: CoverageSignup["personKind"] = "MEMBER", over: Partial<CoverageSignup> = {}): CoverageSignup => ({
  personId, personKind: kind, personActive: true, shiftId, subteamId: "fab", status: "PLANNED", ...over,
});

describe("meal headcounts", () => {
  it("counts each person once per meal, across the shifts that serve it", () => {
    const m = mealCounts(shifts, [su("a", "satM"), su("a", "satA"), su("b", "satA"), su("m", "satM", "MENTOR"), su("a", "satE")]);
    expect(m.get(sat)).toEqual({
      LUNCH: { members: 2, mentors: 1, total: 3 },
      DINNER: { members: 1, mentors: 0, total: 1 },
    });
  });

  it("ignores dropped and deactivated people, cancelled shifts and shifts with no meal", () => {
    const m = mealCounts(shifts, [
      su("a", "satM", "MEMBER", { status: "DROPPED" }),
      su("b", "satM", "MEMBER", { personActive: false }),
      su("c", "sunA"),
      su("d", "sunE"),
    ]);
    expect(m.get(sat)).toEqual({ LUNCH: { members: 0, mentors: 0, total: 0 }, DINNER: { members: 0, mentors: 0, total: 0 } });
    expect(m.has("2027-01-31")).toBe(false);
  });
});
