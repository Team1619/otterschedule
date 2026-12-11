import { describe, expect, it } from "vitest";
import type { CoverageSignup } from "./coverage";
import { cleanProvider, mealCounts, mealPeople, PROVIDER_MAX, type MealShift } from "./meals";

const sat = "2027-01-30";
const shifts: MealShift[] = [
  { id: "satM", localDate: sat, status: "OPEN", meals: ["LUNCH"] },
  { id: "satA", localDate: sat, status: "OPEN", meals: ["LUNCH"] },
  { id: "satE", localDate: sat, status: "OPEN", meals: ["DINNER"] },
  { id: "sunA", localDate: "2027-01-31", status: "OPEN", meals: [] },
  { id: "sunE", localDate: "2027-01-31", status: "CANCELLED", meals: ["DINNER"] },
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

describe("who eats each meal", () => {
  it("lists each person once per meal with their kind, leaving out dropped people", () => {
    const m = mealPeople(shifts, [su("a", "satM"), su("a", "satA"), su("m", "satA", "MENTOR"), su("b", "satE"), su("c", "satE", "MEMBER", { status: "DROPPED" })]);
    expect([...m.get(sat)!.get("LUNCH")!]).toEqual([["a", "MEMBER"], ["m", "MENTOR"]]);
    expect([...m.get(sat)!.get("DINNER")!]).toEqual([["b", "MEMBER"]]);
  });
});

describe("meal provider text", () => {
  it("trims and collapses spaces; blank clears it", () => {
    expect(cleanProvider("  Smith   family ")).toEqual({ ok: true, provider: "Smith family" });
    expect(cleanProvider("   ")).toEqual({ ok: true, provider: null });
    expect(cleanProvider(undefined)).toEqual({ ok: true, provider: null });
  });

  it("refuses more than the maximum length", () => {
    expect(cleanProvider("x".repeat(PROVIDER_MAX)).ok).toBe(true);
    expect(cleanProvider("x".repeat(PROVIDER_MAX + 1))).toEqual({ ok: false, message: "Provided by: 100 characters at most." });
  });
});
