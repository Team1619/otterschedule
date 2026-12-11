import { describe, expect, it } from "vitest";
import { coverageOf, type CoverageSignup } from "./coverage";
import { daysWithoutLead, notSignedUp, type SubteamMember } from "./subteam-checks";
import type { RuleShift } from "./types";

const shift: RuleShift = { id: "tue", localDate: "2027-01-26", status: "OPEN" };
const su = (personId: string, kind: CoverageSignup["personKind"], subteamId: string, over: Partial<CoverageSignup> = {}): CoverageSignup => ({
  personId, personKind: kind, personActive: true, shiftId: "tue", subteamId, status: "PLANNED", ...over,
});

describe("coverage", () => {
  it("counts mentors, members and the HQ total, by subteam", () => {
    const c = coverageOf(shift, [su("m1", "MENTOR", "fab"), su("m2", "MENTOR", "cad"), su("s1", "MEMBER", "fab"), su("s2", "MEMBER", "fab"), su("s3", "MEMBER", "cad")], 2);
    expect(c).toMatchObject({ mentors: 2, members: 3, total: 5, shortOfMentors: false });
    expect(c.bySubteam).toEqual({ fab: { mentors: 1, members: 2 }, cad: { mentors: 1, members: 1 } });
  });

  it("flags fewer than two mentors, counting a mentor once whatever subteam", () => {
    const c = coverageOf(shift, [su("m1", "MENTOR", "fab"), su("s1", "MEMBER", "fab")], 2);
    expect(c.shortOfMentors).toBe(true);
  });

  it("ignores dropped, no-show and deactivated people", () => {
    const c = coverageOf(shift, [
      su("m1", "MENTOR", "fab"),
      su("m2", "MENTOR", "fab", { status: "DROPPED" }),
      su("m3", "MENTOR", "fab", { personActive: false }),
      su("s1", "MEMBER", "fab", { status: "NO_SHOW" }),
      su("s2", "MEMBER", "fab", { status: "ATTENDED" }),
    ], 2);
    expect(c).toMatchObject({ mentors: 1, members: 1, total: 2, shortOfMentors: true });
  });

  it("counts someone signed up for two subteams once on the shift and under each subteam", () => {
    const c = coverageOf(shift, [su("m1", "MENTOR", "fab", { otherSubteamIds: ["cad"] }), su("s1", "MEMBER", "fab", { otherSubteamIds: ["cad", "fab"] })], 2);
    expect(c).toMatchObject({ mentors: 1, members: 1, total: 2, shortOfMentors: true });
    expect(c.bySubteam).toEqual({ fab: { mentors: 1, members: 1 }, cad: { mentors: 1, members: 1 } });
  });

  it("never flags cancelled shifts", () => {
    expect(coverageOf({ ...shift, status: "CANCELLED" }, [], 2).shortOfMentors).toBe(false);
  });
});

describe("lead or assistant lead present every meeting day", () => {
  const members: SubteamMember[] = [
    { personId: "lead", kind: "MEMBER", active: true, isPrimary: true, role: "LEAD" },
    { personId: "asst", kind: "MEMBER", active: true, isPrimary: true, role: "ASSISTANT_LEAD" },
    { personId: "s1", kind: "MEMBER", active: true, isPrimary: true, role: "NONE" },
  ];
  const shifts: RuleShift[] = [
    { id: "mon", localDate: "2027-01-25", status: "OPEN" },
    { id: "tue", localDate: "2027-01-26", status: "OPEN" },
    { id: "thu", localDate: "2027-01-28", status: "CANCELLED" },
    { id: "satM", localDate: "2027-01-30", status: "OPEN" },
    { id: "satE", localDate: "2027-01-30", status: "OPEN" },
  ];
  const at = (personId: string, shiftId: string, over: Partial<CoverageSignup> = {}): CoverageSignup => ({
    personId, personKind: "MEMBER", personActive: true, shiftId, subteamId: "any", status: "PLANNED", ...over,
  });

  it("lists meeting days with neither the lead nor the assistant lead signed up", () => {
    const signups = [at("lead", "mon"), at("asst", "satE"), at("s1", "tue")];
    expect(daysWithoutLead(members, shifts, signups, "2027-01-25")).toEqual(["2027-01-26"]);
  });

  it("ignores leads meetings, cancelled shifts, dropped signups and days before `from`", () => {
    const signups = [at("lead", "tueMeeting"), at("asst", "mon", { status: "DROPPED" })];
    expect(daysWithoutLead(members, shifts, signups, "2027-01-26")).toEqual(["2027-01-26", "2027-01-30"]);
  });

  it("a deactivated lead does not count as present", () => {
    const gone = members.map((m) => (m.personId === "lead" ? { ...m, active: false } : m));
    expect(daysWithoutLead(gone, shifts, [at("lead", "mon")], "2027-01-25")).toContain("2027-01-25");
  });
});

describe("not signed up yet", () => {
  it("lists active members of the subteam, secondary ones too, with no planned signups; never mentors", () => {
    const members: SubteamMember[] = [
      { personId: "a", kind: "MEMBER", active: true, isPrimary: true, role: "NONE" },
      { personId: "b", kind: "MEMBER", active: true, isPrimary: true, role: "NONE" },
      { personId: "c", kind: "MEMBER", active: true, isPrimary: false, role: "NONE" },
      { personId: "d", kind: "MEMBER", active: false, isPrimary: true, role: "NONE" },
      { personId: "e", kind: "MENTOR", active: true, isPrimary: true, role: "LEAD_MENTOR" },
      { personId: "f", kind: "MEMBER", active: true, isPrimary: true, role: "NONE" },
    ];
    const signups: CoverageSignup[] = [
      { personId: "a", personKind: "MEMBER", personActive: true, shiftId: "x", subteamId: "fab", status: "PLANNED" },
      { personId: "f", personKind: "MEMBER", personActive: true, shiftId: "x", subteamId: "fab", status: "DROPPED" },
    ];
    expect(notSignedUp(members, signups)).toEqual(["b", "c", "f"]);
  });
});
