import { describe, expect, it } from "vitest";
import { domainList, onTeamDomain, rosterEmailDomains } from "./roster/config";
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
    expect(rosterEmailDomains({ ROSTER_EMAIL_DOMAIN: " Example.ORG " })).toEqual(["example.org"]);
    expect(() => rosterEmailDomains({})).toThrow(/ROSTER_EMAIL_DOMAIN/);
    expect(() => rosterEmailDomains({ ROSTER_EMAIL_DOMAIN: " " })).toThrow(/ROSTER_EMAIL_DOMAIN/);
  });
});

describe("several team domains", () => {
  it("reads a comma- or space-separated list, lower-cased, without repeats or a leading @", () => {
    expect(rosterEmailDomains({ ROSTER_EMAIL_DOMAIN: "team1619.org, @Up-A-Creek.org team1619.org" })).toEqual(["team1619.org", "up-a-creek.org"]);
    expect(() => rosterEmailDomains({ ROSTER_EMAIL_DOMAIN: "team1619.org, not a domain" })).toThrow(/"not" is not a domain/);
  });

  it("matches an address on any of them exactly, never a subdomain or a lookalike", () => {
    const d = ["team1619.org", "up-a-creek.org"];
    expect(onTeamDomain("A@Up-A-Creek.org", d)).toBe(true);
    expect(onTeamDomain("a@team1619.org", d)).toBe(true);
    expect(onTeamDomain("a@mail.team1619.org", d)).toBe(false);
    expect(onTeamDomain("a@team1619.org.evil.test", d)).toBe(false);
    expect(onTeamDomain("team1619.org", d)).toBe(false);
  });

  it("names them in prose", () => {
    expect(domainList(["a.org"])).toBe("a.org");
    expect(domainList(["a.org", "b.org"], "@")).toBe("@a.org or @b.org");
    expect(domainList(["a.org", "b.org", "c.org"])).toBe("a.org, b.org or c.org");
  });
});
