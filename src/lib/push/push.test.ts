import { describe, expect, it } from "vitest";
import { isPushEndpoint } from "./endpoint";
import { joinRequestPush, mentorShortPush, roleRequestPush, rosterShortPush, subteamBulkDropPush, subteamDropPush } from "./messages";
import { topicsFor } from "./topics";

const shift = { name: "Saturday morning", localDate: new Date("2027-01-09T00:00:00Z"), startLocal: "09:00" };

describe("push messages", () => {
  it("name the person and shift and link to where to act", () => {
    expect(joinRequestPush({ name: "Oak Joiner" })).toEqual({
      title: "Someone is waiting to join",
      body: "Oak Joiner signed in for the first time and is waiting for approval.",
      url: "/planner/requests",
      tag: "requests",
    });
    expect(mentorShortPush({ shift, mentors: 1, min: 2, droppedBy: "Pat Mentor", shiftId: "s1" })).toMatchObject({
      body: "Saturday morning, Sat, Jan 9, 2027, 9:00 am now has 1 mentor (needs 2) after Pat Mentor dropped.",
      url: "/coverage/shift/s1",
    });
    expect(rosterShortPush({ count: 3, min: 2 }).body).toBe("The roster import left 3 upcoming shifts with fewer than 2 mentors.");
  });

  it("say what role was asked for, or nothing when nothing was", () => {
    expect(roleRequestPush({ name: "Ada", kind: "MENTOR", leadRole: null })?.body).toBe("Ada asked to be a mentor.");
    expect(roleRequestPush({ name: "Ada", kind: null, leadRole: "ASSISTANT_LEAD" })?.body).toBe("Ada asked for the assistant lead role.");
    expect(roleRequestPush({ name: "Ada", kind: "MEMBER", leadRole: "LEAD" })?.body).toBe("Ada asked to be a member and for the lead role.");
    expect(roleRequestPush({ name: "Ada", kind: null, leadRole: null })).toBeNull();
  });

  it("mark late drops with the hours left", () => {
    const late = subteamDropPush({ shift, personName: "Sam", subteamName: "Fabrication", hoursBefore: 5.5, shiftId: "s1" });
    expect(late.title).toBe("Late drop: Fabrication");
    expect(late.body).toBe("Sam dropped Saturday morning, Sat, Jan 9, 2027, 9:00 am, 5 hours before it starts.");
    expect(subteamDropPush({ shift, personName: "Sam", subteamName: "Fabrication", hoursBefore: null, shiftId: "s1" }).title).toBe("Drop: Fabrication");
  });
});

describe("bulk drop push (Stop repeating)", () => {
  it("is one notification for the batch, from the first shift", () => {
    expect(subteamBulkDropPush({ shifts: [shift, shift], personName: "Sam", subteamName: "Fabrication", late: false, personId: "p1" })).toEqual({
      title: "Drops: Fabrication",
      body: "Sam dropped 2 shifts, starting Saturday morning, Sat, Jan 9, 2027, 9:00 am.",
      url: "/coverage",
      tag: "drops-p1",
    });
    expect(subteamBulkDropPush({ shifts: [shift], personName: "Sam", subteamName: "Fabrication", late: true, personId: "p1" }).title).toBe("Late drops: Fabrication");
  });
});

describe("push topics", () => {
  const base = { isPlanner: false, isAdmin: false, kind: "MEMBER" as const, pending: false, memberships: [] };
  const lead = [{ subteam: { id: "x", name: "X" }, isPrimary: true, role: "LEAD" as const }];
  it("planners get requests and mentor gaps; leads get their subteams' drops; members get none", () => {
    expect(topicsFor(base)).toEqual([]);
    expect(topicsFor({ ...base, kind: "MENTOR", isPlanner: true }).map((t) => t.topic)).toEqual(["JOIN_REQUEST", "ROLE_REQUEST", "MENTOR_SHORT"]);
    expect(topicsFor({ ...base, memberships: lead }).map((t) => t.topic)).toEqual(["SUBTEAM_DROP"]);
    expect(topicsFor({ ...base, isAdmin: true }).map((t) => t.topic)).toEqual(["JOIN_REQUEST", "ROLE_REQUEST", "MENTOR_SHORT"]);
    // Nobody waiting to join gets anything.
    expect(topicsFor({ ...base, isAdmin: true, pending: true, memberships: lead })).toEqual([]);
  });
});

describe("push endpoints", () => {
  it("only the browsers' push services", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://jmt17.google.com/fcm/send/abc", // Chromium builds without Google's API keys, e.g. Thorium
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ]) expect(isPushEndpoint(ok), ok).toBe(true);
    for (const bad of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com:8443/x",
      "https://evil.example/fcm.googleapis.com",
      "https://fcm.googleapis.com.evil.example/x",
      "https://jmt17.google.com.evil.example/fcm/send/abc",
      "https://jmt.google.com/fcm/send/abc",
      "https://jmtx.google.com/fcm/send/abc",
      "https://evil.google.com/fcm/send/abc",
      "https://localhost/x",
      "https://169.254.169.254/latest",
      "not a url",
    ]) expect(isPushEndpoint(bad), bad).toBe(false);
  });
});
