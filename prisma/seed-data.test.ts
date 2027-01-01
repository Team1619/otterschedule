import { describe, expect, it } from "vitest";
import { buildRoster, MENTOR_COUNT, PLANNER_COUNT, MEMBER_COUNT, SUBTEAMS } from "./seed-data";

const roster = buildRoster();

describe("fake roster", () => {
  it("has the planned head counts", () => {
    expect(roster.filter((p) => p.kind === "MEMBER")).toHaveLength(MEMBER_COUNT);
    expect(roster.filter((p) => p.kind === "MENTOR" && !p.isPlanner)).toHaveLength(MENTOR_COUNT);
    expect(roster.filter((p) => p.isPlanner)).toHaveLength(PLANNER_COUNT);
    expect(roster.filter((p) => p.isMealCoordinator)).toHaveLength(1);
    expect(roster.filter((p) => p.isTeamLead).map((p) => p.kind)).toEqual(["MEMBER"]);
  });

  it("uses only fake, unique emails", () => {
    const emails = roster.map((p) => p.email);
    expect(new Set(emails).size).toBe(emails.length);
    for (const e of emails) expect(e).toMatch(/@team1619\.test$/);
  });

  it("includes every handbook subteam plus Drive Team", () => {
    expect(SUBTEAMS.map((s) => s.name)).toContain("Drive Team");
    expect(SUBTEAMS).toHaveLength(12);
  });

  it("gives every subteam a member lead and a lead mentor", () => {
    for (const s of SUBTEAMS) {
      const roles = roster.flatMap((p) => p.memberships.filter((m) => m.subteam === s.name).map((m) => [p.kind, m.role]));
      expect(roles).toContainEqual(["MEMBER", "LEAD"]);
      expect(roles).toContainEqual(["MENTOR", "LEAD_MENTOR"]);
    }
  });

  it("gives the four required subteams an assistant lead", () => {
    for (const s of SUBTEAMS.filter((t) => t.assistantLeadRequired)) {
      const has = roster.some((p) => p.memberships.some((m) => m.subteam === s.name && m.role === "ASSISTANT_LEAD"));
      expect(has, s.name).toBe(true);
    }
  });

  it("gives each member and mentor exactly one primary subteam", () => {
    for (const p of roster.filter((r) => r.kind !== "VOLUNTEER")) {
      expect(p.memberships.filter((m) => m.isPrimary), p.displayName).toHaveLength(1);
    }
    expect(roster.some((p) => p.memberships.some((m) => !m.isPrimary))).toBe(true);
  });

  it("never makes a member a planner, and the volunteer has no subteam", () => {
    expect(roster.some((p) => p.kind === "MEMBER" && p.isPlanner)).toBe(false);
    const volunteer = roster.find((p) => p.kind === "VOLUNTEER")!;
    expect(volunteer.memberships).toHaveLength(0);
    expect(volunteer.isPlanner).toBe(false);
  });
});
