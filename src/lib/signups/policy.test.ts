import { describe, expect, it } from "vitest";
import { cleanNote, parseReason, refuseSignup, type PolicyPerson, type PolicyShift } from "./policy";

const now = new Date("2027-01-20T12:00:00Z");
const shift: PolicyShift = { status: "OPEN", seasonId: "s27", startsAt: new Date("2027-01-26T01:00:00Z") };
const member: PolicyPerson = { kind: "MEMBER", active: true, subteams: [{ id: "fab", seasonId: "s27" }, { id: "drive", seasonId: "s27" }] };

describe("signup policy", () => {
  it("allows a member to sign up under their own subteam", () => {
    expect(refuseSignup(member, shift, ["fab"], null, now)).toBeNull();
    expect(refuseSignup(member, shift, ["drive"], null, now)).toBeNull();
  });

  it("allows signing up again after dropping", () => {
    expect(refuseSignup(member, shift, ["fab"], "DROPPED", now)).toBeNull();
  });

  it("refuses a second signup for the same shift", () => {
    expect(refuseSignup(member, shift, ["fab"], "PLANNED", now)).toMatch(/Already/);
  });

  it("refuses cancelled shifts and started shifts", () => {
    expect(refuseSignup(member, { ...shift, status: "CANCELLED" }, ["fab"], null, now)).toMatch(/cancelled/);
    expect(refuseSignup(member, { ...shift, startsAt: now }, ["fab"], null, now)).toMatch(/started/);
  });

  it("refuses volunteers, inactive people, and subteams that are not the person's own", () => {
    expect(refuseSignup({ ...member, kind: "VOLUNTEER" }, shift, ["fab"], null, now)).toMatch(/Volunteers/);
    expect(refuseSignup({ ...member, active: false }, shift, ["fab"], null, now)).toMatch(/active/);
    expect(refuseSignup(member, shift, ["software"], null, now)).toMatch(/own subteams/);
    expect(refuseSignup({ ...member, subteams: [{ id: "fab", seasonId: "s26" }] }, shift, ["fab"], null, now)).toMatch(/own subteams/);
  });

  it("allows several of the person's subteams at once, and refuses none or any not theirs", () => {
    expect(refuseSignup(member, shift, ["fab", "drive"], null, now)).toBeNull();
    expect(refuseSignup(member, shift, ["fab", "software"], null, now)).toMatch(/own subteams/);
    expect(refuseSignup(member, shift, [], null, now)).toMatch(/at least one/);
  });

  it("requires a known reason and trims notes", () => {
    expect(parseReason("SICK")).toBe("SICK");
    expect(parseReason("BORED")).toBeNull();
    expect(cleanNote("  ")).toBeNull();
    expect(cleanNote("x".repeat(300))).toHaveLength(200);
  });
});
