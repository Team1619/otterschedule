import { describe, expect, it } from "vitest";
import { warningsForEdit } from "./edit-warnings";
import { mentorCount, twoMentorWarning } from "./two-mentors";
import type { RuleShift, RuleSignup, Thresholds } from "./types";
import { checkWeek, weekOf, type WeeklyPerson } from "./weekly";

const T: Thresholds = {
  minMentorsPerShift: 2,
  minShiftsPerWeek: 3,
  leadMinShiftsPerWeek: 4,
  maxShiftsPerWeek: 7,
  mentorMaxShiftsPerWeek: 5,
  requiredWeekdays: [2, 4],
  minCalendarShiftsForWeeklyCheck: 5,
};

// A normal week, Mon Jan 25 – Sun Jan 31, 2027: Mon, Tue, Thu, Fri evenings; Sat M A E; Sun A E.
const WEEK = "2027-01-25";
const normalWeek: RuleShift[] = [
  ["mon", "2027-01-25"], ["tue", "2027-01-26"], ["thu", "2027-01-28"], ["fri", "2027-01-29"],
  ["satM", "2027-01-30"], ["satA", "2027-01-30"], ["satE", "2027-01-30"], ["sunA", "2027-01-31"], ["sunE", "2027-01-31"],
].map(([id, localDate]) => ({ id, localDate, status: "OPEN" }));
const member: WeeklyPerson = { id: "s1", kind: "MEMBER", isLeadOrAssistant: false };
const lead: WeeklyPerson = { id: "s1", kind: "MEMBER", isLeadOrAssistant: true };
const su = (shiftId: string, over: Partial<RuleSignup> = {}): RuleSignup => ({
  personId: "s1", personKind: "MEMBER", personActive: true, shiftId, status: "PLANNED", ...over,
});
const rulesOf = (w: { warnings: { rule: string }[] }) => w.warnings.map((x) => x.rule).sort();

describe("weekly member checks", () => {
  it("passes with 3 shifts including a Tuesday", () => {
    const r = checkWeek(member, WEEK, normalWeek, [su("tue"), su("satM"), su("sunA")], T);
    expect(r).toMatchObject({ planned: 3, checked: true, warnings: [] });
  });

  it("flags fewer than 3, and 4 for leads and assistant leads", () => {
    const three = [su("tue"), su("satM"), su("sunA")];
    expect(rulesOf(checkWeek(member, WEEK, normalWeek, three.slice(0, 2), T))).toEqual(["WEEKLY_MINIMUM"]);
    expect(rulesOf(checkWeek(lead, WEEK, normalWeek, three, T))).toEqual(["WEEKLY_MINIMUM"]);
    expect(rulesOf(checkWeek(lead, WEEK, normalWeek, [...three, su("fri")], T))).toEqual([]);
  });

  it("flags a week with no Tuesday or Thursday shift", () => {
    expect(rulesOf(checkWeek(member, WEEK, normalWeek, [su("mon"), su("satM"), su("sunA")], T))).toEqual(["REQUIRED_WEEKDAY"]);
    expect(rulesOf(checkWeek(member, WEEK, normalWeek, [su("thu"), su("satM"), su("sunA")], T))).toEqual([]);
    const [w] = checkWeek(member, WEEK, normalWeek, [su("mon"), su("satM"), su("sunA")], T).warnings;
    expect(w.message).toBe("No Tuesday or Thursday shift this week.");
  });

  it("uses another team's weekdays and minimums, and can turn the weekday rule off", () => {
    // A team that meets for its full-team night on Mondays and needs 2 shifts a week.
    const other: Thresholds = { ...T, minShiftsPerWeek: 2, requiredWeekdays: [1] };
    const noMonday = checkWeek(member, WEEK, normalWeek, [su("tue"), su("satM")], other);
    expect(rulesOf(noMonday)).toEqual(["REQUIRED_WEEKDAY"]);
    expect(noMonday.warnings[0].message).toBe("No Monday shift this week.");
    expect(rulesOf(checkWeek(member, WEEK, normalWeek, [su("mon"), su("satM")], other))).toEqual([]);
    const weekend: Thresholds = { ...T, requiredWeekdays: [0, 6, 5] };
    expect(checkWeek(member, WEEK, normalWeek, [su("mon"), su("tue"), su("thu")], weekend).warnings[0].message).toBe(
      "No Friday, Saturday or Sunday shift this week.",
    );
    const off: Thresholds = { ...T, requiredWeekdays: [] };
    expect(rulesOf(checkWeek(member, WEEK, normalWeek, [su("mon"), su("satM"), su("sunA")], off))).toEqual([]);
  });

  it("holds mentors to their own maximum only, unless it is off", () => {
    const mentor: WeeklyPerson = { ...member, kind: "MENTOR" };
    const six = normalWeek.slice(0, 6).map((s) => su(s.id, { personKind: "MENTOR" }));
    expect(rulesOf(checkWeek(mentor, WEEK, normalWeek, six, T))).toEqual(["WEEKLY_MAXIMUM"]);
    expect(rulesOf(checkWeek(mentor, WEEK, normalWeek, six.slice(1), T))).toEqual([]);
    expect(rulesOf(checkWeek(mentor, WEEK, normalWeek, six, { ...T, mentorMaxShiftsPerWeek: 0 }))).toEqual([]);
    expect(rulesOf(checkWeek({ ...member, kind: "VOLUNTEER" }, WEEK, normalWeek, six, T))).toEqual([]);
  });

  it("warns above the maximum", () => {
    const eight = normalWeek.slice(0, 8).map((s) => su(s.id));
    expect(rulesOf(checkWeek(member, WEEK, normalWeek, eight, T))).toEqual(["WEEKLY_MAXIMUM"]);
  });

  it("ignores dropped signups and cancelled shifts", () => {
    const shifts = normalWeek.map((s) => (s.id === "satM" ? { ...s, status: "CANCELLED" as const } : s));
    const r = checkWeek(member, WEEK, shifts, [su("tue"), su("satM"), su("sunA", { status: "DROPPED" })], T);
    expect(r.planned).toBe(1);
    expect(r.calendarShifts).toBe(8);
  });

  it("ignores the signups of a deactivated member", () => {
    const gone = [su("tue"), su("satM"), su("sunA")].map((x) => ({ ...x, personActive: false }));
    expect(checkWeek(member, WEEK, normalWeek, gone, T).planned).toBe(0);
  });

  it("counts attended signups", () => {
    expect(checkWeek(member, WEEK, normalWeek, [su("tue", { status: "ATTENDED" }), su("satM"), su("sunA")], T).warnings).toEqual([]);
  });

  it("skips weeks with fewer than 5 shifts on the calendar (Duluth week)", () => {
    const duluth: RuleShift[] = [{ id: "mar1", localDate: "2027-03-01", status: "OPEN" }];
    const r = checkWeek(member, "2027-03-01", duluth, [], T);
    expect(r).toMatchObject({ checked: false, warnings: [] });
  });

  it("does not require a weekday the week's calendar does not have (kickoff week)", () => {
    const kickoff: RuleShift[] = ["satM", "satA", "satE"].map((id) => ({ id, localDate: "2027-01-09", status: "OPEN" }));
    const sun: RuleShift[] = ["sunM", "sunA", "sunE"].map((id) => ({ id, localDate: "2027-01-10", status: "OPEN" }));
    const r = checkWeek(member, "2027-01-04", [...kickoff, ...sun], [su("satM"), su("satA"), su("sunE")], T);
    expect(r).toMatchObject({ checked: true, warnings: [] });
  });

  it("never checks mentors", () => {
    expect(checkWeek({ ...member, kind: "MENTOR" }, WEEK, normalWeek, [], T).checked).toBe(false);
  });

  it("weeks run Monday to Sunday", () => {
    expect(weekOf("2027-01-31")).toBe("2027-01-25");
    expect(weekOf("2027-02-01")).toBe("2027-02-01");
  });
});

describe("two mentors present", () => {
  const shift = normalWeek[1];
  const m = (personId: string, over: Partial<RuleSignup> = {}): RuleSignup => ({
    personId, personKind: "MENTOR", personActive: true, shiftId: shift.id, status: "PLANNED", ...over,
  });

  it("flags fewer than two mentors, counting planned and attended", () => {
    expect(twoMentorWarning(shift, [m("a")], T)?.rule).toBe("TWO_MENTORS");
    expect(twoMentorWarning(shift, [m("a"), m("b", { status: "ATTENDED" })], T)).toBeNull();
  });

  it("ignores dropped mentors, members and volunteers", () => {
    const signups = [m("a"), m("b", { status: "DROPPED" }), { ...m("c"), personKind: "MEMBER" as const }, { ...m("d"), personKind: "VOLUNTEER" as const }];
    expect(mentorCount(shift.id, signups)).toBe(1);
  });

  it("a deactivated mentor never counts", () => {
    const signups = [m("a"), m("b", { personActive: false })];
    expect(mentorCount(shift.id, signups)).toBe(1);
    expect(twoMentorWarning(shift, signups, T)?.rule).toBe("TWO_MENTORS");
  });

  it("follows the season's own minimum", () => {
    const three = { minMentorsPerShift: 3 };
    const two = ["m1", "m2"].map((id) => su(shift.id, { personId: id, personKind: "MENTOR" }));
    expect(twoMentorWarning(shift, two, T)).toBeNull();
    expect(twoMentorWarning(shift, two, three)).toMatchObject({ shortBy: 1, message: "Fewer than 3 mentors signed up (2)." });
  });

  it("does not flag cancelled shifts", () => {
    expect(twoMentorWarning({ ...shift, status: "CANCELLED" }, [], T)).toBeNull();
  });
});

describe("planner edit warnings", () => {
  it("names rules the edit newly breaks, not ones already broken", () => {
    const before = [su("tue"), su("satM"), su("sunA")];
    const after = [su("satM"), su("sunA")]; // drop Tuesday
    const w = warningsForEdit({ person: member, shifts: normalWeek, before, after, affectedShiftIds: ["tue"], thresholds: T });
    // The Tuesday shift had no mentors before either, so TWO_MENTORS is not new.
    expect(w.map((x) => x.rule).sort()).toEqual(["REQUIRED_WEEKDAY", "WEEKLY_MINIMUM"]);
  });

  it("warns when a mentor drop leaves a shift short", () => {
    const mentor: WeeklyPerson = { id: "m1", kind: "MENTOR", isLeadOrAssistant: false };
    const mk = (personId: string): RuleSignup => ({ personId, personKind: "MENTOR", personActive: true, shiftId: "tue", status: "PLANNED" });
    const w = warningsForEdit({
      person: mentor,
      shifts: normalWeek,
      before: [mk("m1"), mk("m2")],
      after: [{ ...mk("m1"), status: "DROPPED" }, mk("m2")],
      affectedShiftIds: ["tue"],
      thresholds: T,
    });
    expect(w.map((x) => x.rule)).toEqual(["TWO_MENTORS"]);
  });

  it("warns when an edit makes an already-broken rule worse, but not when it makes it better", () => {
    const mentor: WeeklyPerson = { id: "m1", kind: "MENTOR", isLeadOrAssistant: false };
    const m1: RuleSignup = { personId: "m1", personKind: "MENTOR", personActive: true, shiftId: "tue", status: "PLANNED" };
    // One mentor -> none: the shift was already short, and is now worse.
    const worse = warningsForEdit({
      person: mentor, shifts: normalWeek, before: [m1], after: [{ ...m1, status: "DROPPED" }], affectedShiftIds: ["tue"], thresholds: T,
    });
    expect(worse.map((x) => x.rule)).toEqual(["TWO_MENTORS"]);
    expect(worse[0].message).toContain("(0)");
    // None -> one: still short, but better. No warning.
    const better = warningsForEdit({
      person: mentor, shifts: normalWeek, before: [], after: [m1], affectedShiftIds: ["tue"], thresholds: T,
    });
    expect(better).toEqual([]);
    // A member going from 1 to 2 shifts is still below 3, but better: no warning. 2 -> 1 warns.
    const up = warningsForEdit({ person: member, shifts: normalWeek, before: [su("tue")], after: [su("tue"), su("satM")], affectedShiftIds: ["satM"], thresholds: T });
    expect(up).toEqual([]);
    const down = warningsForEdit({ person: member, shifts: normalWeek, before: [su("tue"), su("satM")], after: [su("tue")], affectedShiftIds: ["satM"], thresholds: T });
    expect(down.map((x) => x.rule)).toEqual(["WEEKLY_MINIMUM"]);
  });

  it("says nothing when the edit breaks nothing new", () => {
    const before = [su("tue"), su("satM"), su("sunA")];
    const after = [su("thu"), su("satM"), su("sunA")]; // move Tue -> Thu
    const mentors: RuleSignup[] = ["tue", "thu"].flatMap((id) => ["m1", "m2"].map((p) => ({ personId: p, personKind: "MENTOR" as const, personActive: true, shiftId: id, status: "PLANNED" as const })));
    expect(warningsForEdit({ person: member, shifts: normalWeek, before: [...before, ...mentors], after: [...after, ...mentors], affectedShiftIds: ["tue", "thu"], thresholds: T })).toEqual([]);
  });
});
