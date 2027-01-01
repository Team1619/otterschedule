import { describe, expect, it } from "vitest";
import { roleLine } from "./home";

const m = (name: string, role: "NONE" | "LEAD" | "ASSISTANT_LEAD" | "LEAD_MENTOR", isPrimary = true) => ({ role, isPrimary, subteam: { name } });
const base = { isPlanner: false, isMealCoordinator: false };

describe("the role line", () => {
  it("names the type and each lead role with its subteam", () => {
    expect(roleLine({ ...base, kind: "MEMBER", memberships: [m("Fabrication", "NONE")] })).toBe("Member");
    expect(roleLine({ ...base, kind: "MENTOR", memberships: [m("Fabrication", "NONE")] })).toBe("Mentor");
    expect(roleLine({ ...base, kind: "MEMBER", memberships: [m("Fabrication", "LEAD")] })).toBe("Member · Fabrication Lead");
    expect(roleLine({ ...base, kind: "MEMBER", memberships: [m("Hardware Design", "ASSISTANT_LEAD")] })).toBe("Member · Hardware Design Assistant Lead");
    expect(roleLine({ ...base, kind: "MENTOR", memberships: [m("Robot Software", "LEAD_MENTOR")] })).toBe("Mentor · Robot Software Lead Mentor");
  });

  it("names a team lead, who is always a member", () => {
    expect(roleLine({ ...base, kind: "MEMBER", isTeamLead: true, memberships: [m("Strategy", "LEAD")] })).toBe("Member · Team lead · Strategy Lead");
    expect(roleLine({ ...base, kind: "MENTOR", isTeamLead: true, memberships: [] })).toBe("Mentor");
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
