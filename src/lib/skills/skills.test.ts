import { describe, expect, it } from "vitest";
import { skillGaps } from "@/lib/rules/skills";
import type { CoverageSignup } from "@/lib/rules/coverage";
import { readStarChart } from "./star-chart";

const SKILLS = ["ProtoTRAK", "Lathe", "Atrump"];

describe("Star Chart CSV", () => {
  it("reads yes marks per skill, case-insensitive columns, any order", () => {
    const r = readStarChart("Name,EMAIL,lathe,ProtoTRAK\nA,A@team1619.test,yes,\nB,b@team1619.test,x,✓\n", SKILLS);
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      { line: 2, email: "a@team1619.test", skills: ["Lathe"] },
      { line: 3, email: "b@team1619.test", skills: ["Lathe", "ProtoTRAK"] },
    ]);
  });

  it("refuses a skill that has two columns", () => {
    const r = readStarChart("email,Lathe,lathe\na@x,yes,yes", SKILLS);
    expect(r.rows).toEqual([]);
    expect(r.errors).toEqual([{ line: 1, message: "These skills have more than one column: Lathe." }]);
  });

  it("refuses unknown columns, missing email and duplicates", () => {
    expect(readStarChart("email,Laser\na@x,yes", SKILLS).errors[0].message).toMatch(/Unknown columns: laser/);
    expect(readStarChart("name,lathe\nA,yes", SKILLS).errors[0].message).toBe('Missing column "email".');
    expect(readStarChart("email,lathe\na@x,yes\nA@x,", SKILLS).errors).toEqual([{ line: 3, message: "a@x is also on line 2." }]);
  });
});

describe("skill gaps", () => {
  const shift = { id: "sat", localDate: "2027-01-30", type: "WORK_SHIFT" as const, status: "OPEN" as const };
  const su = (personId: string, over: Partial<CoverageSignup> = {}): CoverageSignup => ({
    personId, personKind: "MEMBER", personActive: true, shiftId: "sat", subteamId: "any", status: "PLANNED", ...over,
  });
  const holders = new Map([
    ["ProtoTRAK", new Set(["a"])],
    ["Lathe", new Set(["b", "m"])],
  ]);

  it("lists required skills nobody signed up holds", () => {
    expect(skillGaps(shift, [su("a")], SKILLS, holders)).toEqual(["Lathe", "Atrump"]);
    expect(skillGaps(shift, [su("a"), su("m", { personKind: "MENTOR" })], SKILLS, holders)).toEqual(["Atrump"]);
  });

  it("ignores dropped and deactivated people; no gaps on cancelled shifts or subteams without skills", () => {
    expect(skillGaps(shift, [su("a", { status: "DROPPED" }), su("b", { personActive: false })], SKILLS, holders)).toEqual(SKILLS);
    expect(skillGaps({ ...shift, status: "CANCELLED" }, [], SKILLS, holders)).toEqual([]);
    expect(skillGaps(shift, [], [], holders)).toEqual([]);
  });
});
