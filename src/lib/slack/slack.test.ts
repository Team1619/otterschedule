import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { BULK_LISTED, bulkDropAlert, dropAlert, rosterShortAlert, twoMentorAlert } from "./messages";
import { isAllowedWebhook } from "./send";

const shift = { name: "Weekday evening", localDate: new Date("2027-02-16T00:00:00Z"), startLocal: "18:00" };

describe("Slack messages", () => {
  it("roster alert uses the season's mentor minimum", () => {
    const t = rosterShortAlert({ count: 3, min: 3, appUrl: "https://schedule.example.org" });
    expect(t).toContain("3 upcoming shifts with fewer than 3 mentors");
    expect(t).not.toContain("two");
    expect(rosterShortAlert({ count: 1, min: 2, appUrl: "https://schedule.example.org" })).toContain("1 upcoming shift with fewer than 2 mentors");
  });

  it("two-mentor alert names the shift, the count and who dropped, and links to it", () => {
    const t = twoMentorAlert({ shift, mentors: 1, min: 2, droppedBy: "Cyan Dummett", appUrl: "https://schedule.team1619.org", shiftId: "s1" });
    expect(t).toContain("*Weekday evening, Tue, Feb 16, 2027, 6:00 pm* now has 1 mentor (needs 2) after Cyan Dummett dropped.");
    expect(t).toContain("<https://schedule.team1619.org/coverage/shift/s1|See the shift>");
  });

  it("drop alert names the person, subteam, shift and leads, never a reason", () => {
    const base = { shift, personName: "Avery <Testwell>", subteamName: "Fabrication", leadNames: ["Blake Lead"], appUrl: "https://x", shiftId: "s1" };
    expect(dropAlert({ ...base, hoursBefore: null })).toBe(
      ":information_source: Avery &lt;Testwell&gt; (Fabrication) dropped *Weekday evening, Tue, Feb 16, 2027, 6:00 pm*. Leads: Blake Lead. <https://x/coverage/shift/s1|See the shift>",
    );
  });

  it("a drop within the late-drop window is marked as a late drop", () => {
    const base = { shift, personName: "A", subteamName: "B", leadNames: [], appUrl: "https://x", shiftId: "s1" };
    expect(dropAlert({ ...base, hoursBefore: 5.7 })).toContain(":warning: *Late drop:* A (B) dropped *Weekday evening, Tue, Feb 16, 2027, 6:00 pm*, 5 hours before it starts.");
    expect(dropAlert({ ...base, hoursBefore: 0.4 })).toContain("less than an hour before");
    expect(dropAlert({ ...base, hoursBefore: 1.5 })).toContain(", 1 hour before it starts.");
  });
});

describe("bulk drop message (Stop repeating)", () => {
  const week = (i: number) => ({ ...shift, localDate: new Date(Date.UTC(2027, 1, 16 + 7 * i)) });
  const base = { personName: "Avery", subteamName: "Fabrication", leadNames: ["Blake Lead"], appUrl: "https://x" };

  it("is one message listing the shifts, with no reason", () => {
    expect(bulkDropAlert({ ...base, shifts: [week(0), week(1)], hoursBeforeFirst: null })).toBe(
      ":information_source: Avery (Fabrication) dropped 2 shifts: *Weekday evening, Tue, Feb 16, 2027, 6:00 pm*; *Weekday evening, Tue, Feb 23, 2027, 6:00 pm*. Leads: Blake Lead. <https://x/coverage|See coverage>",
    );
  });

  it("lists the first few and counts the rest, and marks a late first drop", () => {
    const many = Array.from({ length: BULK_LISTED + 3 }, (_, i) => week(i));
    const t = bulkDropAlert({ ...base, shifts: many, hoursBeforeFirst: 5.5 });
    expect(t).toMatch(/^:warning: \*Late drop:\* Avery \(Fabrication\) dropped 9 shifts: /);
    expect(t).toContain("; and 3 more. The first starts in 5 hours.");
    expect(t.match(/Weekday evening/g)).toHaveLength(BULK_LISTED);
  });
});

describe("webhook URLs", () => {
  it("accepts only Slack incoming webhooks in production", () => {
    expect(isAllowedWebhook("https://hooks.slack.com/services/T0/B0/xyz", {})).toBe(true);
    expect(isAllowedWebhook("http://hooks.slack.com/services/T0/B0/xyz", {})).toBe(false);
    expect(isAllowedWebhook("https://evil.example/services/x", {})).toBe(false);
    expect(isAllowedWebhook("https://hooks.slack.com.evil.example/services/x", {})).toBe(false);
    expect(isAllowedWebhook("not a url", {})).toBe(false);
  });

  it("allows any http(s) URL only in development with SLACK_ALLOW_ANY_WEBHOOK", () => {
    expect(isAllowedWebhook("http://host.docker.internal:4599/x", { SLACK_ALLOW_ANY_WEBHOOK: "true", NODE_ENV: "development" })).toBe(true);
    expect(isAllowedWebhook("http://host.docker.internal:4599/x", { SLACK_ALLOW_ANY_WEBHOOK: "true", NODE_ENV: "production" })).toBe(false);
  });
});
