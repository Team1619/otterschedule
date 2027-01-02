import { describe, expect, it } from "vitest";
import type { CoverageSignup } from "./coverage";
import { handoffsOf, overlapMinutes, type HandoffShift } from "./handoffs";

const shift = (id: string, localDate: string, startLocal: string, endLocal: string, status: HandoffShift["status"] = "OPEN"): HandoffShift => ({ id, localDate, startLocal, endLocal, status });
const tue = shift("tue", "2027-01-19", "18:00", "21:00");
const thu = shift("thu", "2027-01-21", "18:00", "21:00");
const morning = shift("morning", "2027-01-23", "09:00", "13:00");
const afternoon = shift("afternoon", "2027-01-23", "12:00", "17:00");
const on = (shiftId: string, people: string[], over: Partial<CoverageSignup> = {}): CoverageSignup[] =>
  people.map((personId) => ({ personId, personKind: "MEMBER", personActive: true, shiftId, subteamId: "fab", status: "PLANNED", ...over }));
const states = (shifts: HandoffShift[], signups: CoverageSignup[]) => handoffsOf("fab", shifts, signups).map((h) => `${h.from.id}-${h.to.id} ${h.state}`);

describe("handoffs", () => {
  it("one person on both shifts is enough, and says who leaves and who arrives", () => {
    const [h] = handoffsOf("fab", [tue, thu], [...on("tue", ["a", "b"]), ...on("thu", ["b", "c"])]);
    expect(h).toMatchObject({ state: "STAYS", staying: ["b"], leaving: ["a"], arriving: ["c"] });
  });

  it("an all-new group on another day is a gap", () => {
    expect(states([tue, thu], [...on("tue", ["a", "b"]), ...on("thu", ["c"])])).toEqual(["tue-thu GAP"]);
  });

  it("an all-new group on a shift that overlaps meets the one before", () => {
    expect(overlapMinutes(morning, afternoon)).toBe(60);
    expect(states([morning, afternoon], [...on("morning", ["a"]), ...on("afternoon", ["b"])])).toEqual(["morning-afternoon MEETS"]);
  });

  it("shifts that only touch, or share a time on different days, do not meet", () => {
    expect(overlapMinutes(morning, shift("x", "2027-01-23", "13:00", "17:00"))).toBe(0);
    expect(overlapMinutes(tue, thu)).toBe(0);
  });

  it("skips shifts nobody on the subteam is on, and cancelled ones", () => {
    const signups = [...on("tue", ["a"]), ...on("morning", ["a"])];
    expect(states([tue, thu, morning], signups)).toEqual(["tue-morning STAYS"]);
    expect(states([tue, { ...thu, status: "CANCELLED" }, morning], [...signups, ...on("thu", ["z"])])).toEqual(["tue-morning STAYS"]);
  });

  it("counts neither volunteers, other subteams, dropped signups nor inactive people", () => {
    const base = [...on("tue", ["a"]), ...on("thu", ["b"])];
    for (const over of [{ personKind: "VOLUNTEER" }, { subteamId: "sw" }, { status: "DROPPED" }, { personActive: false }] as Partial<CoverageSignup>[]) {
      expect(states([tue, thu], [...base, ...on("tue", ["x"], over), ...on("thu", ["x"], over)])).toEqual(["tue-thu GAP"]);
    }
  });

  it("counts mentors like members: one on both shifts carries the work over", () => {
    const mentor = { personKind: "MENTOR" } as const;
    const signups = [...on("tue", ["a"]), ...on("thu", ["b"]), ...on("tue", ["m"], mentor), ...on("thu", ["m"], mentor)];
    expect(handoffsOf("fab", [tue, thu], signups)[0]).toMatchObject({ state: "STAYS", staying: ["m"], leaving: ["a"], arriving: ["b"] });
    // A shift with only a mentor is staffed, not skipped.
    expect(states([tue, thu, morning], [...on("tue", ["a"]), ...on("thu", ["m"], mentor), ...on("morning", ["a"])])).toEqual(["tue-thu GAP", "thu-morning GAP"]);
  });

  it("has nothing to say about one shift, or none", () => {
    expect(handoffsOf("fab", [tue], on("tue", ["a"]))).toEqual([]);
    expect(handoffsOf("fab", [], [])).toEqual([]);
  });
});
