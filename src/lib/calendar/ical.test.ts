import { describe, expect, it } from "vitest";
import { buildFeed, escapeText, foldLine } from "./ical";

describe("iCal feed", () => {
  it("escapes text values", () => {
    expect(escapeText("Fab; CAD, and\\more\nnext")).toBe("Fab\\; CAD\\, and\\\\more\\nnext");
  });

  it("folds long lines at 75 octets, counting multi-byte characters", () => {
    const folded = foldLine("SUMMARY:" + "é".repeat(60));
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe("SUMMARY:" + "é".repeat(60));
  });

  it("builds a valid calendar with UTC times, CRLF line ends and stable ids", () => {
    const feed = buildFeed("Team 1619 shifts", [
      {
        uid: "shift-1@schedule.team1619.org",
        start: new Date("2027-03-14T22:00:00Z"),
        end: new Date("2027-03-15T03:00:00Z"),
        summary: "Team 1619: Sunday evening, Fabrication",
        updated: new Date("2026-12-01T07:00:00Z"),
      },
    ]);
    expect(feed.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(feed.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(feed).toContain("\r\nUID:shift-1@schedule.team1619.org\r\n");
    expect(feed).toContain("\r\nDTSTART:20270314T220000Z\r\n");
    expect(feed).toContain("\r\nDTEND:20270315T030000Z\r\n");
    expect(feed).toContain("\r\nSUMMARY:Team 1619: Sunday evening\\, Fabrication\r\n");
    expect(feed.split("\r\n").filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
    expect(feed.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("an empty feed is still a valid calendar", () => {
    expect(buildFeed("x", [])).toBe(
      "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//OtterSchedule//OtterSchedule//EN\r\nCALSCALE:GREGORIAN\r\nMETHOD:PUBLISH\r\nNAME:x\r\nX-WR-CALNAME:x\r\nX-PUBLISHED-TTL:PT1H\r\nREFRESH-INTERVAL;VALUE=DURATION:PT1H\r\nEND:VCALENDAR\r\n",
    );
  });
});
