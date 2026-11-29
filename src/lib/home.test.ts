import { describe, expect, it } from "vitest";
import { nextSevenDays, roleLine } from "./home";

const m = (name: string, role: "NONE" | "LEAD" | "ASSISTANT_LEAD" | "LEAD_MENTOR", isPrimary = true) => ({ role, isPrimary, subteam: { name } });
const base = { isPlanner: false, isMealCoordinator: false };

describe("Home role line", () => {
  it("names the type and each lead role with its subteam", () => {
    expect(roleLine({ ...base, kind: "MEMBER", memberships: [m("Fabrication", "NONE")] })).toBe("Member");
    expect(roleLine({ ...base, kind: "MENTOR", memberships: [m("Fabrication", "NONE")] })).toBe("Mentor");
    expect(roleLine({ ...base, kind: "MEMBER", memberships: [m("Fabrication", "LEAD")] })).toBe("Member · Fabrication Lead");
    expect(roleLine({ ...base, kind: "MEMBER", memberships: [m("Hardware Design", "ASSISTANT_LEAD")] })).toBe("Member · Hardware Design Assistant Lead");
    expect(roleLine({ ...base, kind: "MENTOR", memberships: [m("Robot Software", "LEAD_MENTOR")] })).toBe("Mentor · Robot Software Lead Mentor");
  });

  it("adds Planner and Meal coordinator where they apply", () => {
    expect(roleLine({ kind: "MENTOR", isPlanner: true, isMealCoordinator: false, memberships: [m("Systems", "NONE")] })).toBe("Mentor · Planner");
    expect(roleLine({ kind: "VOLUNTEER", isPlanner: false, isMealCoordinator: true, memberships: [] })).toBe("Volunteer · Meal coordinator");
    expect(roleLine({ kind: "MEMBER", isPlanner: true, isMealCoordinator: false, memberships: [] })).toBe("Member"); // never a planner
    expect(
      roleLine({ kind: "MENTOR", isPlanner: true, isMealCoordinator: true, memberships: [m("Strategy", "LEAD_MENTOR", false), m("Fabrication", "LEAD_MENTOR")] }),
    ).toBe("Mentor · Fabrication Lead Mentor · Strategy Lead Mentor · Planner · Meal coordinator");
  });
});

describe("Home next 7 days", () => {
  const s = (localDate: string, hour = 18) => ({ localDate, startsAt: new Date(new Date(`${localDate}T00:00:00Z`).getTime() + (hour + 7) * 3_600_000) });
  it("lists today through six days ahead, in order", () => {
    const r = nextSevenDays([s("2027-02-09"), s("2027-02-02"), s("2027-02-08"), s("2027-02-06", 9)], "2027-02-02");
    expect(r.week.map((x) => x.localDate)).toEqual(["2027-02-02", "2027-02-06", "2027-02-08"]);
    expect(r.next).toBeNull();
  });
  it("with nothing this week, gives the next shift after it", () => {
    const r = nextSevenDays([s("2027-02-20"), s("2027-02-12")], "2027-02-02");
    expect(r.week).toEqual([]);
    expect(r.next?.localDate).toBe("2027-02-12");
  });
  it("with nothing at all, gives nothing", () => {
    expect(nextSevenDays([], "2027-02-02")).toEqual({ week: [], next: null });
  });
});
