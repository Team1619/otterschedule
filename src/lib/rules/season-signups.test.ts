import { describe, expect, it } from "vitest";
import { seasonSignupProgress, type SeasonPerson } from "./season-signups";
import type { SignupStatus } from "./types";

const people: SeasonPerson[] = [
  { personId: "m1", kind: "MEMBER", active: true },
  { personId: "m2", kind: "MEMBER", active: true },
  { personId: "m3", kind: "MEMBER", active: true },
  { personId: "gone", kind: "MEMBER", active: false },
  { personId: "t1", kind: "MENTOR", active: true },
  { personId: "t2", kind: "MENTOR", active: true },
  { personId: "v1", kind: "VOLUNTEER", active: true },
];
const su = (personId: string, status: SignupStatus = "PLANNED", personActive = true) => ({ personId, status, personActive });

describe("season signup progress", () => {
  it("counts members and mentors with a planned or attended signup, and lists the rest", () => {
    const r = seasonSignupProgress(people, [su("m1"), su("m1"), su("m2", "ATTENDED"), su("t1")]);
    expect(r.members).toEqual({ signedUp: 2, total: 3 });
    expect(r.mentors).toEqual({ signedUp: 1, total: 2 });
    expect(r.all).toEqual({ signedUp: 3, total: 5 });
    expect(r.notSignedUp).toEqual(["m3", "t2"]);
  });

  it("dropped and no-show signups don't count as signed up", () => {
    const r = seasonSignupProgress(people, [su("m1", "DROPPED"), su("t1", "NO_SHOW")]);
    expect(r.all.signedUp).toBe(0);
    expect(r.notSignedUp).toEqual(["m1", "m2", "m3", "t1", "t2"]);
  });

  it("leaves out deactivated people and volunteers, even with signups", () => {
    const r = seasonSignupProgress(people, [su("gone", "PLANNED", false), su("v1")]);
    expect(r.all.total).toBe(5);
    expect(r.notSignedUp).not.toContain("gone");
    expect(r.notSignedUp).not.toContain("v1");
  });

  it("an empty roster is 0 of 0", () => {
    expect(seasonSignupProgress([], [])).toEqual({
      members: { signedUp: 0, total: 0 },
      mentors: { signedUp: 0, total: 0 },
      all: { signedUp: 0, total: 0 },
      notSignedUp: [],
    });
  });
});
