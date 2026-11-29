import { describe, expect, it } from "vitest";
import { dueReminders, type ReminderShift, type ReminderSignup } from "./plan";

const fab = { id: "fab", name: "Fabrication", webhook: "https://hooks.slack.com/services/T/FAB/x", members: ["a", "b", "c", "m"] };
const shifts: ReminderShift[] = [
  { id: "satM", localDate: "2027-01-30", name: "Saturday morning", startLocal: "09:00" },
  { id: "satE", localDate: "2027-01-30", name: "Saturday evening", startLocal: "16:00" },
];
const signups: ReminderSignup[] = [
  { personId: "a", shiftId: "satM", subteamId: "fab", kind: "MEMBER" },
  { personId: "m", shiftId: "satM", subteamId: "fab", kind: "MENTOR" },
  { personId: "x", shiftId: "satM", subteamId: "cad", kind: "MEMBER" },
];
const base = { signupDeadline: "2026-12-31", sendAt: "18:00", deadlineDaysBefore: 3, appUrl: "https://s", subteams: [fab], shifts, signups };

describe("Slack reminders", () => {
  it("the evening before a meeting day: that day's shifts with the subteam's counts", () => {
    const r = dueReminders({ ...base, today: "2027-01-29", timeNow: "18:05" });
    expect(r).toHaveLength(1);
    expect(r[0].key).toBe("daybefore:fab:2027-01-30");
    expect(r[0].text).toContain("Tomorrow, Sat, Jan 30, 2027, Fabrication:");
    expect(r[0].text).toContain("• 9:00 am Saturday morning: 1 member, 1 mentor");
    expect(r[0].text).toContain("• 4:00 pm Saturday evening: 0 members, 0 mentors");
  });

  it("nothing before 6 pm, and nothing when tomorrow has no shifts", () => {
    expect(dueReminders({ ...base, today: "2027-01-29", timeNow: "17:59" })).toEqual([]);
    expect(dueReminders({ ...base, today: "2027-01-26", timeNow: "19:00" })).toEqual([]);
  });

  it("three days before the deadline: how many have not signed up, never who", () => {
    const r = dueReminders({ ...base, today: "2026-12-28", timeNow: "18:00", shifts: [] });
    expect(r).toHaveLength(1);
    expect(r[0].key).toBe("deadline:fab:2026-12-28");
    expect(r[0].text).toContain("2 of 4 people on Fabrication have not signed up");
    for (const id of ["b", "c"]) expect(r[0].text).not.toContain(` ${id} `);
  });

  it("no deadline reminder when everyone has signed up, or on other days", () => {
    const all = fab.members.map((p) => ({ personId: p, shiftId: "satM", subteamId: "fab", kind: "MEMBER" as const }));
    expect(dueReminders({ ...base, today: "2026-12-28", timeNow: "18:00", shifts: [], signups: all })).toEqual([]);
    expect(dueReminders({ ...base, today: "2026-12-27", timeNow: "18:00", shifts: [] })).toEqual([]);
  });

  it("follows a season's own reminder time and lead days", () => {
    const own = { ...base, sendAt: "07:30", deadlineDaysBefore: 7, shifts: [] };
    expect(dueReminders({ ...own, today: "2026-12-24", timeNow: "07:29" })).toEqual([]);
    expect(dueReminders({ ...own, today: "2026-12-24", timeNow: "07:30" }).map((r) => r.key)).toEqual(["deadline:fab:2026-12-24"]);
    expect(dueReminders({ ...own, today: "2026-12-28", timeNow: "18:00" })).toEqual([]);
  });
});
