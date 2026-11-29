import { describe, expect, it } from "vitest";
import { atCap, capMessage, targetErrors, targetLevel, targetsOf } from "./targets";

const core = { min: 2, goal: 4, optimal: 5, cap: 7 }; // the starting targets

describe("subteam member targets", () => {
  it("a subteam without targets has no level and no cap", () => {
    expect(targetsOf({ memberMin: null, memberGoal: null, memberOptimal: null, memberCap: null })).toBeNull();
    expect(targetsOf({ memberMin: 2, memberGoal: 4, memberOptimal: 5, memberCap: null })).toBeNull();
    expect(targetLevel(0, null)).toBeNull();
    expect(atCap(50, null)).toBe(false);
  });

  it("colours the count: amber below the minimum, plain up to the goal, green at goal, stronger at optimal", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => targetLevel(n, core))).toEqual([
      "BELOW_MIN", "BELOW_MIN", "PLAIN", "PLAIN", "GOAL", "OPTIMAL", "OPTIMAL", "OPTIMAL", "OPTIMAL",
    ]);
  });

  it("is at the cap from the cap on: the cap warns, it never blocks", () => {
    expect(atCap(6, core)).toBe(false);
    expect(atCap(7, core)).toBe(true);
    expect(atCap(9, core)).toBe(true);
    expect(capMessage("Fabrication", 7)).toBe("Fabrication already has 7 members on this shift.");
  });

  it("planner targets must be whole numbers going up in order", () => {
    expect(targetErrors(core)).toEqual([]);
    expect(targetErrors({ min: 3, goal: 3, optimal: 3, cap: 3 })).toEqual([]);
    expect(targetErrors({ min: 5, goal: 4, optimal: 5, cap: 7 })).toHaveLength(1);
    expect(targetErrors({ min: 2, goal: 4, optimal: 8, cap: 7 })).toHaveLength(1);
    expect(targetErrors({ min: -1, goal: 4, optimal: 5, cap: 7 })).toHaveLength(1);
    expect(targetErrors({ min: 2.5, goal: 4, optimal: 5, cap: 7 })).toHaveLength(1);
  });
});
