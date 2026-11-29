import { describe, expect, it } from "vitest";
import { rosterEmailDomain } from "./roster/config";
import { DEFAULT_BRAND_COLOR, teamFromEnv, teamLabel, validateTeam } from "./team-config";

describe("team settings", () => {
  it("come from the environment until a planner saves them", () => {
    expect(teamFromEnv({ TEAM_NUMBER: "1619", TEAM_NAME: "Up-A-Creek Robotics", TEAM_COLOR: "#6F94E6" })).toEqual({
      teamNumber: 1619,
      teamName: "Up-A-Creek Robotics",
      brandColor: "#6f94e6",
    });
  });

  it("fall back sensibly when the environment is empty or wrong", () => {
    expect(teamFromEnv({})).toEqual({ teamNumber: null, teamName: "Our team", brandColor: DEFAULT_BRAND_COLOR.toLowerCase() });
    expect(teamFromEnv({ TEAM_NUMBER: "254" })).toMatchObject({ teamNumber: 254, teamName: "Team 254" });
    expect(teamFromEnv({ TEAM_NUMBER: "abc", TEAM_COLOR: "blue" })).toMatchObject({ teamNumber: null, brandColor: "#6750a4" });
  });

  it("name the team by number when it has one, else by name", () => {
    expect(teamLabel({ teamNumber: 1619, teamName: "Up-A-Creek Robotics" })).toBe("Team 1619");
    expect(teamLabel({ teamNumber: null, teamName: "Riverside Robotics Club" })).toBe("Riverside Robotics Club");
  });

  it("validate the planner's form", () => {
    expect(validateTeam({ teamNumber: " 1619 ", teamName: "Up-A-Creek Robotics", brandColor: "#6F94E6" })).toEqual({
      ok: true,
      data: { teamNumber: 1619, teamName: "Up-A-Creek Robotics", brandColor: "#6f94e6" },
    });
    expect(validateTeam({ teamNumber: "", teamName: "Club", brandColor: "#000000" })).toMatchObject({ ok: true, data: { teamNumber: null } });
    const bad = validateTeam({ teamNumber: "16.5", teamName: " ", brandColor: "red" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join(" | ")).toMatch(/Team number.*Team name.*Brand color/);
  });
});

describe("roster email domain", () => {
  it("is required: there is no built-in team domain", () => {
    expect(rosterEmailDomain({ ROSTER_EMAIL_DOMAIN: " Example.ORG " })).toBe("example.org");
    expect(() => rosterEmailDomain({})).toThrow(/ROSTER_EMAIL_DOMAIN/);
    expect(() => rosterEmailDomain({ ROSTER_EMAIL_DOMAIN: " " })).toThrow(/ROSTER_EMAIL_DOMAIN/);
  });
});
