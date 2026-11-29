import { describe, expect, it } from "vitest";
import { EXAMPLE_SEASON_CONFIG } from "../../prisma/seed-data";
import { parseSeasonConfig, seasonRow, specialDateRows, subteamRows } from "./season-config";

/** A different, smaller team: Mondays required, East Coast time, two subteams, defaults elsewhere. */
const otherTeam = {
  name: "2027 Build Season",
  timeZone: "America/New_York",
  kickoff: "2027-01-09",
  startDate: "2027-01-09",
  endDate: "2027-03-31",
  signupOpens: "2026-12-15",
  signupDeadline: "2027-01-05",
  rules: { minShiftsPerWeek: 2, leadMinShiftsPerWeek: 3, requiredWeekdays: [1] },
  subteams: [{ name: "Build", memberTargets: { min: 1, goal: 3, optimal: 4, cap: 6 } }, { name: "Business" }],
  templates: [
    { name: "Weeknight", weekdays: [1, 3], startTime: "17:30", endTime: "20:00", code: "E", meals: [] },
    { name: "Saturday", weekdays: [6], startTime: "10:00", endTime: "15:00", code: "M", meals: ["LUNCH"] },
  ],
  specialDates: [{ type: "NO_MEETING", from: "2027-02-15", to: "2027-02-19", label: "Winter break" }],
};

describe("season config", () => {
  it("reads the Team 1619 example", () => {
    expect(EXAMPLE_SEASON_CONFIG.subteams).toHaveLength(12);
    expect(EXAMPLE_SEASON_CONFIG.rules.requiredWeekdays).toEqual([2, 4]);
    expect(seasonRow(EXAMPLE_SEASON_CONFIG).signupDeadline.toISOString()).toBe("2027-01-01T06:59:59.000Z"); // end of Dec 31, MST
  });

  it("reads another team's season and fills in the default rules", () => {
    const r = parseSeasonConfig(otherTeam);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const row = seasonRow(r.config);
    expect(row).toMatchObject({ timeZone: "America/New_York", minShiftsPerWeek: 2, requiredWeekdays: [1], minMentorsPerShift: 2, reminderTime: "18:00" });
    expect(row.signupOpens.toISOString()).toBe("2026-12-15T05:00:00.000Z"); // midnight EST
    expect(subteamRows(r.config)).toEqual([
      { name: "Build", assistantLeadRequired: false, requiredSkills: [], memberMin: 1, memberGoal: 3, memberOptimal: 4, memberCap: 6 },
      { name: "Business", assistantLeadRequired: false, requiredSkills: [], memberMin: null, memberGoal: null, memberOptimal: null, memberCap: null },
    ]);
    expect(specialDateRows(r.config).map((d) => d.date)).toEqual(["2027-02-15", "2027-02-16", "2027-02-17", "2027-02-18", "2027-02-19"]);
  });

  it("names the field behind each problem", () => {
    const r = parseSeasonConfig({
      ...otherTeam,
      timeZone: "Mars/Olympus",
      rules: { minShiftsPerWeek: 9 },
      subteams: [{ name: "Build" }, { name: "Build" }],
      templates: [{ ...otherTeam.templates[0], endTime: "17:00" }],
      specialDates: [
        { type: "FULL_DAY", from: "2027-02-15", to: "2027-02-15", label: "" },
        { type: "NO_MEETING", from: "2027-04-01", to: "2027-04-01" },
      ],
      surprise: true,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const all = r.errors.join("\n");
    expect(all).toMatch(/timeZone: .*IANA/);
    expect(all).toMatch(/templates\.0: End must be after start/);
    expect(all).toMatch(/Full days need a label/);
    expect(all).toMatch(/surprise/);
  });

  it("refuses duplicates, dates outside the season and rules that contradict each other", () => {
    const r = parseSeasonConfig({
      ...otherTeam,
      rules: { minShiftsPerWeek: 9 },
      subteams: [{ name: "Build" }, { name: "Build" }],
      specialDates: [{ type: "NO_MEETING", from: "2027-04-01", to: "2027-04-01" }],
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const all = r.errors.join("\n");
    expect(all).toMatch(/maxShiftsPerWeek/);
    expect(all).toMatch(/Subteam "Build" is listed twice/);
    expect(all).toMatch(/2027-04-01 is outside the season/);
  });
});
