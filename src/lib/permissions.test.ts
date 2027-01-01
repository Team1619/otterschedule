import { describe, expect, it } from "vitest";
import {
  canManageSubteam,
  canSeeSeasonOf,
  canViewSubteam,
  canViewWorkload,
  isTeamLead,
  canHaveCalendarLink,
  canSeeDroppedList,
  canSeeEmails,
  canSeeMentorFlag,
  canSeeReasonsAndNotes,
  canSignUp,
  canViewCoverage,
  canViewMeals,
  canEditFood,
  canSeeFoodNeeds,
  countsAsMentor,
  isAdmin,
  isPlanner,
  isSubteamLead,
  navItemsFor,
  type MembershipRole,
  type Viewer,
} from "./permissions";

function viewer(over: Partial<Viewer> = {}, roles: MembershipRole[] = ["NONE"]): Viewer {
  return {
    id: "p1",
    displayName: "Test Person",
    kind: "MEMBER",
    isPlanner: false,
    isMealCoordinator: false,
    isTeamLead: false,
    isAdmin: false,
    pending: false,
    onboarded: true,
    memberships: roles.map((role, i) => ({ role, isPrimary: i === 0, subteam: { id: `s${i}`, name: `Sub ${i}` } })),
    ...over,
  };
}

const hrefs = (v: Viewer) => navItemsFor(v).map((i) => i.href);

describe("admins", () => {
  it("any kind of person can be an admin, and Admin is in their navigation", () => {
    for (const kind of ["MEMBER", "MENTOR", "VOLUNTEER"] as const) {
      const v = viewer({ kind, isAdmin: true }, kind === "VOLUNTEER" ? [] : ["NONE"]);
      expect(isAdmin(v)).toBe(true);
      expect(hrefs(v)).toContain("/admin");
    }
    expect(isAdmin(viewer())).toBe(false);
    expect(hrefs(viewer())).not.toContain("/admin");
  });

  it("an admin, of any kind, may see and do everything, but signs up only as a member or mentor", () => {
    const v = viewer({ kind: "VOLUNTEER", isAdmin: true }, []);
    expect(isPlanner(v)).toBe(true);
    expect(canSeeEmails(v)).toBe(true);
    expect(canSeeReasonsAndNotes(v)).toBe(true);
    expect(canSeeDroppedList(v)).toBe(true);
    expect(canSeeMentorFlag(v)).toBe(true);
    expect(canViewCoverage(v)).toBe(true);
    expect(canViewMeals(v)).toBe(true);
    expect(canViewSubteam(v, "any")).toBe(true);
    expect(canSignUp(v)).toBe(false);
    expect(hrefs(v)).toEqual(["/", "/calendar", "/coverage", "/subteam", "/meals", "/planner", "/admin"]);
  });

  it("a pending person can do nothing yet, even with flags set", () => {
    const v = viewer({ kind: "MENTOR", isAdmin: true, isPlanner: true, pending: true });
    expect(canSignUp(v)).toBe(false);
    expect(isPlanner(v)).toBe(false);
    expect(isAdmin(v)).toBe(false);
    expect(canViewCoverage(v)).toBe(false);
  });

  it("a planner who is also an admin gets Admin after Planner", () => {
    expect(hrefs(viewer({ kind: "MENTOR", isPlanner: true, isAdmin: true })).slice(-2)).toEqual(["/planner", "/admin"]);
  });
});

describe("permissions", () => {
  it("members and mentors sign up; volunteers never do", () => {
    expect(canSignUp(viewer({ kind: "MEMBER" }))).toBe(true);
    expect(canSignUp(viewer({ kind: "MENTOR" }))).toBe(true);
    expect(canSignUp(viewer({ kind: "VOLUNTEER" }))).toBe(false);
    expect(canSignUp(viewer({ kind: "VOLUNTEER", isMealCoordinator: true }))).toBe(false);
  });

  it("only mentors count toward the two-mentor rule", () => {
    expect(countsAsMentor(viewer({ kind: "MENTOR" }))).toBe(true);
    expect(countsAsMentor(viewer({ kind: "MEMBER" }))).toBe(false);
    expect(countsAsMentor(viewer({ kind: "VOLUNTEER", isMealCoordinator: true }))).toBe(false);
  });

  it("a member lead never gains planner rights", () => {
    const lead = viewer({ kind: "MEMBER" }, ["LEAD"]);
    expect(isSubteamLead(lead)).toBe(true);
    expect(isPlanner(lead)).toBe(false);
    expect(hrefs(lead)).not.toContain("/planner");
    expect(canViewMeals(lead)).toBe(false);
  });

  it("lead roles come from memberships", () => {
    expect(isSubteamLead(viewer({}, ["NONE", "ASSISTANT_LEAD"]))).toBe(true);
    expect(isSubteamLead(viewer({}, ["NONE"]))).toBe(false);
  });

  it("planners are always mentors: a planner flag on anyone else grants nothing", () => {
    expect(isPlanner(viewer({ kind: "MENTOR", isPlanner: true }))).toBe(true);
    expect(isPlanner(viewer({ kind: "MEMBER", isPlanner: true }))).toBe(false);
    expect(isPlanner(viewer({ kind: "VOLUNTEER", isPlanner: true }))).toBe(false);
    expect(hrefs(viewer({ kind: "MEMBER", isPlanner: true }))).not.toContain("/planner");
    expect(canViewMeals(viewer({ kind: "MEMBER", isPlanner: true }))).toBe(false);
  });

  it("every member and mentor sees who is signed up; volunteers do not", () => {
    expect(canViewCoverage(viewer())).toBe(true);
    expect(canViewCoverage(viewer({}, ["ASSISTANT_LEAD"]))).toBe(true);
    expect(canViewCoverage(viewer({ kind: "MENTOR" }))).toBe(true);
    expect(canViewCoverage(viewer({ kind: "MENTOR", isPlanner: true }))).toBe(true);
    expect(canViewCoverage(viewer({ kind: "VOLUNTEER", isMealCoordinator: true }, []))).toBe(false);
  });

  // Roster visibility. Names and "running late" are for everyone who can open Coverage.
  const member = viewer();
  const memberLead = viewer({}, ["LEAD"]);
  const assistant = viewer({}, ["ASSISTANT_LEAD"]);
  const mentor = viewer({ kind: "MENTOR" });
  const leadMentor = viewer({ kind: "MENTOR" }, ["LEAD_MENTOR"]);
  const planner = viewer({ kind: "MENTOR", isPlanner: true });
  const coordinator = viewer({ kind: "VOLUNTEER", isMealCoordinator: true }, []);

  it("drop reasons and notes: mentors and planners only", () => {
    for (const v of [mentor, leadMentor, planner]) expect(canSeeReasonsAndNotes(v)).toBe(true);
    for (const v of [member, memberLead, assistant, coordinator]) expect(canSeeReasonsAndNotes(v)).toBe(false);
  });

  it("who dropped: mentors, planners, member leads and assistant leads", () => {
    for (const v of [mentor, leadMentor, planner, memberLead, assistant]) expect(canSeeDroppedList(v)).toBe(true);
    for (const v of [member, coordinator]) expect(canSeeDroppedList(v)).toBe(false);
  });

  it("a personal calendar link: everyone who signs up, members and mentors; not volunteers or people waiting", () => {
    for (const v of [member, memberLead, assistant, mentor, leadMentor]) expect(canHaveCalendarLink(v)).toBe(true);
    expect(canHaveCalendarLink({ kind: "VOLUNTEER" })).toBe(false);
    expect(canHaveCalendarLink({ kind: "MEMBER", pending: true })).toBe(false);
  });

  it("emails: planners only", () => {
    expect(canSeeEmails(planner)).toBe(true);
    for (const v of [member, memberLead, mentor, leadMentor, coordinator]) expect(canSeeEmails(v)).toBe(false);
  });

  it("the two-mentor flag and Mentor gaps: everyone but members without a lead role", () => {
    for (const v of [memberLead, assistant, mentor, leadMentor, planner]) expect(canSeeMentorFlag(v)).toBe(true);
    for (const v of [member, coordinator]) expect(canSeeMentorFlag(v)).toBe(false);
    // A planner flag on a member grants nothing.
    expect(canSeeMentorFlag(viewer({ isPlanner: true }))).toBe(false);
  });

  it("meal headcounts are for the meal coordinator and planners", () => {
    expect(canViewMeals(viewer({ kind: "VOLUNTEER", isMealCoordinator: true }))).toBe(true);
    expect(canViewMeals(viewer({ kind: "MENTOR", isPlanner: true }))).toBe(true);
    expect(canViewMeals(viewer({ kind: "MENTOR" }))).toBe(false);
  });

  it("My subteam: its member lead and assistant lead, every mentor on it, and planners", () => {
    const lead = viewer({}, ["LEAD"]); // leads s0
    expect(canViewSubteam(lead, "s0")).toBe(true);
    expect(canViewSubteam(lead, "s9")).toBe(false);
    expect(canViewSubteam(viewer({}, ["NONE", "ASSISTANT_LEAD"]), "s1")).toBe(true);
    expect(canViewSubteam(viewer({}, ["NONE", "ASSISTANT_LEAD"]), "s0")).toBe(false); // a plain member there
    expect(canViewSubteam(viewer(), "s0")).toBe(false); // ordinary member
    expect(canViewSubteam(viewer({ kind: "MENTOR" }, ["NONE", "NONE"]), "s1")).toBe(true); // any mentor on it
    expect(canViewSubteam(viewer({ kind: "MENTOR" }, ["NONE"]), "s9")).toBe(false); // not on it
    expect(canViewSubteam(viewer({ kind: "MENTOR" }, ["LEAD_MENTOR"]), "s0")).toBe(true);
    expect(canViewSubteam(viewer({ kind: "MENTOR", isPlanner: true }, []), "s9")).toBe(true);
  });

  it("builds navigation per role", () => {
    expect(hrefs(viewer())).toEqual(["/", "/my-shifts", "/calendar", "/coverage"]);
    expect(hrefs(viewer({ kind: "MENTOR" }))).toEqual(["/", "/my-shifts", "/calendar", "/coverage", "/subteam"]);
    expect(hrefs(viewer({ kind: "MENTOR" }, []))).toEqual(["/", "/my-shifts", "/calendar", "/coverage"]); // on no subteam
    expect(hrefs(viewer({ kind: "MENTOR", isPlanner: true }))).toEqual([
      "/",
      "/my-shifts",
      "/calendar",
      "/coverage",
      "/subteam",
      "/meals",
      "/planner",
    ]);
    expect(hrefs(viewer({}, ["LEAD"]))).toEqual(["/", "/my-shifts", "/calendar", "/coverage", "/subteam"]);
    expect(hrefs(viewer({ kind: "VOLUNTEER", isMealCoordinator: true }, []))).toEqual(["/", "/meals"]);
  });
});

describe("team leads", () => {
  const lead = viewer({ isTeamLead: true });

  it("see what a subteam's member lead sees, for every subteam", () => {
    expect(canViewSubteam(lead, "s9")).toBe(true);
    expect(canSeeMentorFlag(lead)).toBe(true);
    expect(canSeeDroppedList(lead)).toBe(true);
    expect(hrefs(lead)).toEqual(["/", "/my-shifts", "/calendar", "/coverage", "/subteam"]);
  });

  it("only look: no subteam tools, reasons, emails, meals, food needs or planner screens", () => {
    expect(canManageSubteam(lead, "s0")).toBe(false);
    expect(canManageSubteam(viewer({ isTeamLead: true }, ["LEAD"]), "s0")).toBe(true); // also leads that one
    expect(canSeeReasonsAndNotes(lead)).toBe(false);
    expect(canSeeEmails(lead)).toBe(false);
    expect(canViewMeals(lead)).toBe(false);
    expect(canSeeFoodNeeds(lead)).toBe(false);
    expect(isPlanner(lead)).toBe(false);
  });

  it("the flag means nothing on a mentor, a volunteer, or someone waiting for approval", () => {
    expect(isTeamLead(viewer({ isTeamLead: true, kind: "MENTOR" }))).toBe(false);
    expect(isTeamLead(viewer({ isTeamLead: true, kind: "VOLUNTEER" }, []))).toBe(false);
    expect(isTeamLead(viewer({ isTeamLead: true, pending: true }))).toBe(false);
  });
});

describe("other people's seasons and workload", () => {
  const member = (...subteamIds: string[]) => ({ id: "other", kind: "MEMBER" as const, subteamIds });
  const mentor = { id: "other", kind: "MENTOR" as const, subteamIds: ["s0"] };

  it("mentors and team leads see every member, but not another mentor", () => {
    for (const v of [viewer({ kind: "MENTOR" }, []), viewer({ isTeamLead: true })]) {
      expect(canViewWorkload(v)).toBe(true);
      expect(canSeeSeasonOf(v, member("s9"))).toBe(true);
      expect(canSeeSeasonOf(v, mentor)).toBe(false);
    }
  });

  it("member leads and assistant leads see the members on the subteams they lead", () => {
    const v = viewer({}, ["NONE", "ASSISTANT_LEAD"]); // leads s1, a plain member of s0
    expect(canViewWorkload(v)).toBe(true);
    expect(canSeeSeasonOf(v, member("s7", "s1"))).toBe(true);
    expect(canSeeSeasonOf(v, member("s0"))).toBe(false);
    expect(canSeeSeasonOf(v, { ...mentor, subteamIds: ["s1"] })).toBe(false);
  });

  it("other members see only their own", () => {
    expect(canViewWorkload(viewer())).toBe(false);
    expect(canSeeSeasonOf(viewer(), member("s0"))).toBe(false);
    expect(canSeeSeasonOf(viewer(), { ...member("s0"), id: "p1" })).toBe(true);
  });

  it("planners and admins see mentors too; volunteers have no season", () => {
    for (const v of [viewer({ kind: "MENTOR", isPlanner: true }), viewer({ kind: "VOLUNTEER", isAdmin: true }, [])]) {
      expect(canSeeSeasonOf(v, mentor)).toBe(true);
      expect(canSeeSeasonOf(v, { id: "v", kind: "VOLUNTEER", subteamIds: [] })).toBe(false);
    }
  });

  it("nobody waiting for approval sees any, and neither do meal coordinators", () => {
    expect(canViewWorkload(viewer({ kind: "MENTOR", pending: true }))).toBe(false);
    expect(canSeeSeasonOf(viewer({ kind: "MENTOR", pending: true }), member("s0"))).toBe(false);
    expect(canViewWorkload(viewer({ kind: "VOLUNTEER", isMealCoordinator: true }, []))).toBe(false);
  });
});

describe("diets and food allergies", () => {
  it("meal coordinators, planners and admins see who eats and what they need; nobody else", () => {
    expect(canSeeFoodNeeds(viewer({ isMealCoordinator: true, kind: "VOLUNTEER" }))).toBe(true);
    expect(canSeeFoodNeeds(viewer({ isPlanner: true, kind: "MENTOR" }))).toBe(true);
    expect(canSeeFoodNeeds(viewer({ isAdmin: true }))).toBe(true);
    expect(canSeeFoodNeeds(viewer())).toBe(false);
    expect(canSeeFoodNeeds(viewer({ kind: "MENTOR" }))).toBe(false);
    expect(canSeeFoodNeeds(viewer({ kind: "MEMBER" }, ["LEAD"]))).toBe(false);
    expect(canSeeFoodNeeds(viewer({ isMealCoordinator: true, pending: true }))).toBe(false);
  });

  it("members and mentors change their own; planners anyone's; meal coordinators only read", () => {
    const other = { id: "p2", kind: "MEMBER" as const };
    expect(canEditFood(viewer(), { id: "p1", kind: "MEMBER" })).toBe(true);
    expect(canEditFood(viewer(), other)).toBe(false);
    expect(canEditFood(viewer({ isMealCoordinator: true, kind: "VOLUNTEER" }), other)).toBe(false);
    expect(canEditFood(viewer({ isPlanner: true, kind: "MENTOR" }), other)).toBe(true);
    expect(canEditFood(viewer({ isAdmin: true }), other)).toBe(true);
    expect(canEditFood(viewer({ isPlanner: true, kind: "MENTOR" }), { id: "v", kind: "VOLUNTEER" })).toBe(false);
    expect(canEditFood(viewer({ pending: true }), { id: "p1", kind: "MEMBER" })).toBe(false);
  });
});
