import { describe, expect, it } from "vitest";
import { diffRoster, parseCsv, readRoster, type CurrentPerson } from "./csv";

const SUBTEAMS = ["Fabrication", "Drive Team", "Robot Software"];
const opts = { subteamNames: SUBTEAMS, emailDomains: ["team1619.test"] };
const HEADER = "name,email,kind,primary_subteam,secondary_subteams,lead_role,planner,meal_coordinator";
const read = (...lines: string[]) => readRoster([HEADER, ...lines].join("\n"), opts);

describe("CSV parsing", () => {
  it("handles quotes, commas and newlines in quotes, doubled quotes, CRLF and a BOM", () => {
    expect(parseCsv('﻿a,"b, c","say ""hi"""\r\n"multi\nline",x,\r\n\r\n')).toEqual([
      ["a", "b, c", 'say "hi"'],
      ["multi\nline", "x", ""],
    ]);
  });
});

describe("reading the roster", () => {
  it("reads members, mentors, volunteers, lead roles and flags", () => {
    const r = read(
      "Avery Testwell,Avery.Testwell@Team1619.test,Member,Fabrication,Drive Team; Robot Software,Lead,,",
      "Cyan Dummett,cyan.dummett@team1619.test,mentor,Robot Software,,lead mentor,yes,",
      "Pat Parent,pat.parent@team1619.test,volunteer,,,,,yes",
    );
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({
      email: "avery.testwell@team1619.test",
      kind: "MEMBER",
      primarySubteam: "Fabrication",
      secondarySubteams: ["Drive Team", "Robot Software"],
      leadRole: "LEAD",
      planner: false,
    });
    expect(r.rows[1]).toMatchObject({ kind: "MENTOR", leadRole: "LEAD_MENTOR", planner: true });
    expect(r.rows[2]).toMatchObject({ kind: "VOLUNTEER", primarySubteam: null, mealCoordinator: true });
  });

  it("accepts columns in any order and leaves optional ones out", () => {
    const r = readRoster("email,name,kind,primary_subteam\na@team1619.test,A B,member,fabrication", opts);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({ name: "A B", primarySubteam: "Fabrication", leadRole: "NONE" });
  });

  it("refuses a member or volunteer as planner (planners are never members)", () => {
    const r = read("A B,a@team1619.test,member,Fabrication,,,yes,", "C D,c@team1619.test,volunteer,,,,yes,");
    expect(r.rows).toEqual([]);
    expect(r.errors.map((e) => e.message)).toEqual(["Only mentors can be planners.", "Only mentors can be planners."]);
  });

  it("reads the optional team_lead column: members only, and left alone without the column", () => {
    const withColumn = (...lines: string[]) => readRoster(["name,email,kind,primary_subteam,team_lead", ...lines].join("\n"), opts);
    expect(withColumn("A B,a@team1619.test,member,Fabrication,yes", "C D,c@team1619.test,member,Fabrication,").rows.map((r) => r.teamLead)).toEqual([true, false]);
    expect(withColumn("E F,e@team1619.test,mentor,Fabrication,yes").errors[0].message).toMatch(/Only members can be team leads/);
    expect(read("A B,a@team1619.test,member,Fabrication,,,,").rows[0].teamLead).toBeUndefined();
  });

  it("reports every problem with its line number", () => {
    const r = read(
      ",a@team1619.test,member,Fabrication,,,,",
      "B,b@gmail.com,member,Fabrication,,,,",
      "C,c@team1619.test,teacher,Fabrication,,,,",
      "D,d@team1619.test,member,Underwater Basket Weaving,,,,",
      "E,e@team1619.test,member,,,,,",
      "F,f@team1619.test,member,Fabrication,,lead mentor,,",
      "G,g@team1619.test,volunteer,Fabrication,,,,",
      "H,a@team1619.test,member,Fabrication,,,,",
      "I,i@team1619.test,member,Fabrication,Fabrication,,,",
    );
    expect(r.rows).toEqual([]);
    expect(r.errors).toEqual([
      { line: 2, message: "Name is missing." },
      { line: 3, message: "b@gmail.com is not a @team1619.test address." },
      { line: 4, message: 'Kind must be member, mentor or volunteer (got "teacher").' },
      { line: 5, message: 'Unknown subteam "Underwater Basket Weaving".' },
      { line: 6, message: "A primary subteam is required for members and mentors." },
      { line: 7, message: "Only a mentor can be a lead mentor." },
      { line: 8, message: "Volunteers are not on a subteam." },
      { line: 9, message: "a@team1619.test is also on line 2." },
      { line: 10, message: "A secondary subteam repeats the primary one." },
    ]);
  });

  it("refuses a file without the required columns, or with unknown ones (no extra personal data)", () => {
    expect(readRoster("name,email\nA,a@team1619.test", opts).errors[0].message).toBe('Missing column "kind".');
    expect(readRoster("name,email,kind,phone\nA,a@team1619.test,member,555", opts).errors[0].message).toMatch(/Unknown columns: phone/);
  });
});

describe("preview diff", () => {
  it("says who becomes a team lead, and nothing when the file has no such column", () => {
    const row = (teamLead?: boolean) => ({ ...read("A B,a@team1619.test,member,Fabrication,,,,").rows[0], ...(teamLead === undefined ? {} : { teamLead }) });
    expect(diffRoster([person({})], [row(true)]).update[0].changes).toEqual(["becomes a team lead"]);
    expect(diffRoster([person({ isTeamLead: true })], [row(false)]).update[0].changes).toEqual(["no longer a team lead"]);
    expect(diffRoster([person({ isTeamLead: true })], [row()]).unchanged).toBe(1);
  });

  const person = (over: Partial<CurrentPerson>): CurrentPerson => ({
    id: "p", email: "a@team1619.test", displayName: "A B", rosterName: "A B", nameChosen: false, subteamsChosen: false, kind: "MEMBER", active: true, pending: false, isPlanner: false, isMealCoordinator: false, isTeamLead: false, isAdmin: false, allergens: [], diets: [], foodNote: null, foodChosen: false,
    memberships: [{ subteam: "Fabrication", isPrimary: true, role: "NONE" }], ...over,
  });

  it("adds new people, updates changed ones, deactivates missing ones and reactivates returning ones", () => {
    const { rows } = read(
      "A B,a@team1619.test,member,Fabrication,,,,",
      "C Changed,c@team1619.test,member,Fabrication,,lead,,",
      "New Person,n@team1619.test,member,Drive Team,,,,",
      "Back Again,b@team1619.test,member,Fabrication,,,,",
    );
    const d = diffRoster(
      [
        person({ id: "a" }),
        person({ id: "c", email: "c@team1619.test", displayName: "C D", rosterName: "C D" }),
        person({ id: "g", email: "gone@team1619.test" }),
        person({ id: "b", email: "b@team1619.test", displayName: "Back Again", rosterName: "Back Again", active: false }),
      ],
      rows,
    );
    expect(d.add.map((r) => r.email)).toEqual(["n@team1619.test"]);
    expect(d.update).toHaveLength(1);
    expect(d.update[0].changes).toEqual(["name C D → C Changed", "subteams or lead role"]);
    expect(d.deactivate.map((p) => p.id)).toEqual(["g"]);
    expect(d.reactivate.map((x) => x.person.id)).toEqual(["b"]);
    expect(d.unchanged).toBe(1);
  });
});

describe("what a person chose in Settings", () => {
  const person = (over: Partial<CurrentPerson>): CurrentPerson => ({
    id: "p", email: "a@team1619.test", displayName: "Ace", rosterName: "A B", nameChosen: true, subteamsChosen: false, kind: "MEMBER", active: true, pending: false,
    isPlanner: false, isMealCoordinator: false, isTeamLead: false, isAdmin: false, allergens: [], diets: [], foodNote: null, foodChosen: false, memberships: [{ subteam: "Fabrication", isPrimary: true, role: "NONE" }], ...over,
  });

  it("a preferred name is not a change; a new roster name is", () => {
    expect(diffRoster([person({})], read("A B,a@team1619.test,member,Fabrication,,,,").rows).unchanged).toBe(1);
    expect(diffRoster([person({})], read("A C,a@team1619.test,member,Fabrication,,,,").rows).update[0].changes).toEqual(["name A B → A C"]);
  });

  it("subteams the person set themselves are kept, unless they become a volunteer", () => {
    const own = person({ subteamsChosen: true, memberships: [{ subteam: "Drive Team", isPrimary: true, role: "NONE" }] });
    expect(diffRoster([own], read("A B,a@team1619.test,member,Fabrication,,,,").rows).unchanged).toBe(1);
    expect(diffRoster([own], read("A B,a@team1619.test,volunteer,,,,,").rows).update[0].changes).toContain("subteams or lead role");
  });
});

describe("people waiting for approval", () => {
  const pending = (over: Partial<CurrentPerson>): CurrentPerson => ({
    id: "w", email: "w@team1619.test", displayName: "W X", rosterName: "W X", nameChosen: false, subteamsChosen: false, kind: "MEMBER", active: true, pending: true,
    isPlanner: false, isMealCoordinator: false, isTeamLead: false, isAdmin: false, allergens: [], diets: [], foodNote: null, foodChosen: false, memberships: [{ subteam: "Fabrication", isPrimary: true, role: "NONE" }], ...over,
  });
  it("are never deactivated for being missing from the file", () => {
    expect(diffRoster([pending({})], []).deactivate).toEqual([]);
  });
  it("are approved when the file lists them", () => {
    expect(diffRoster([pending({})], read("W X,w@team1619.test,member,Fabrication,,,,").rows).update[0].changes).toEqual(["approved through the roster"]);
  });
});

describe("the admin column", () => {
  const person = (over: Partial<CurrentPerson>): CurrentPerson => ({
    id: "p", email: "a@team1619.test", displayName: "A B", rosterName: "A B", nameChosen: false, subteamsChosen: false, kind: "VOLUNTEER", active: true, pending: false, isPlanner: false, isMealCoordinator: false, isTeamLead: false, isAdmin: false, allergens: [], diets: [], foodNote: null, foodChosen: false,
    memberships: [], ...over,
  });

  it("is optional: without it, rows carry no admin value and admin rights are left as they are", () => {
    const { rows } = read("A B,a@team1619.test,volunteer,,,,,");
    expect(rows[0].admin).toBeUndefined();
    expect(diffRoster([person({ isAdmin: true })], rows).unchanged).toBe(1);
  });

  it("grants and removes admin rights for any kind of person", () => {
    const r = readRoster(
      `${HEADER},admin\nA B,a@team1619.test,volunteer,,,,,,yes\nC D,c@team1619.test,member,Fabrication,,,,,`,
      opts,
    );
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => x.admin)).toEqual([true, false]);
    const d = diffRoster([person({}), person({ id: "c", email: "c@team1619.test", displayName: "C D", rosterName: "C D", kind: "MEMBER", isAdmin: true, memberships: [{ subteam: "Fabrication", isPrimary: true, role: "NONE" }] })], r.rows);
    expect(d.update.map((u) => u.changes)).toEqual([["becomes an admin"], ["no longer an admin"]]);
  });
});

describe("large deactivations", () => {
  it("asks for confirmation above 5 people or 20% of the roster, whichever is larger", async () => {
    const { isLargeDeactivation } = await import("./csv");
    expect(isLargeDeactivation(5, 55)).toBe(false);
    expect(isLargeDeactivation(11, 55)).toBe(false);
    expect(isLargeDeactivation(12, 55)).toBe(true);
    expect(isLargeDeactivation(6, 10)).toBe(true);
    expect(isLargeDeactivation(3, 4)).toBe(false); // tiny rosters: up to 5 without asking
  });
});

describe("\"student\" as input", () => {
  it("the kind column accepts student or member, in any letter case, and both mean member", async () => {
    const { parseKind, readRoster } = await import("./csv");
    for (const k of ["member", "Member", "MEMBER", "student", "Student", "STUDENT", " student "]) expect(parseKind(k), k).toBe("MEMBER");
    expect(parseKind("mentor")).toBe("MENTOR");
    expect(parseKind("teacher")).toBeUndefined();
    const r = readRoster(
      "name,email,kind,primary_subteam\nA B,a@team1619.test,Student,Fabrication\nC D,c@team1619.test,member,Fabrication",
      { subteamNames: ["Fabrication"], emailDomains: ["team1619.test"] },
    );
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => x.kind)).toEqual(["MEMBER", "MEMBER"]);
  });

  it("never says \"student\" in its messages", async () => {
    const { readRoster } = await import("./csv");
    const r = readRoster("name,email,kind\nA,a@team1619.test,teacher", { subteamNames: [], emailDomains: ["team1619.test"] });
    expect(r.errors[0].message).toBe('Kind must be member, mentor or volunteer (got "teacher").');
  });
});

describe("several team domains", () => {
  it("accepts an address on any of them and names them all when refusing one", () => {
    const r = readRoster(
      "name,email,kind,primary_subteam\nA B,a@team1619.test,member,Fabrication\nC D,c@upacreek.test,member,Fabrication\nE F,e@other.test,member,Fabrication",
      { subteamNames: ["Fabrication"], emailDomains: ["team1619.test", "upacreek.test"] },
    );
    expect(r.rows.map((x) => x.email)).toEqual(["a@team1619.test", "c@upacreek.test"]);
    expect(r.errors).toEqual([{ line: 4, message: "e@other.test is not a @team1619.test or @upacreek.test address." }]);
  });
});

describe("food columns", () => {
  const person = (over: Partial<CurrentPerson>): CurrentPerson => ({
    id: "p", email: "a@team1619.test", displayName: "A B", rosterName: "A B", nameChosen: false, subteamsChosen: false, kind: "MEMBER", active: true, pending: false, isPlanner: false, isMealCoordinator: false, isTeamLead: false, isAdmin: false,
    allergens: [], diets: [], foodNote: null, foodChosen: false, memberships: [{ subteam: "Fabrication", isPrimary: true, role: "NONE" }], ...over,
  });
  const foodOptions = {
    allergies: [
      { key: "peanuts", kind: "ALLERGY" as const, label: "Peanuts" },
      { key: "tree-nuts", kind: "ALLERGY" as const, label: "Tree nuts" },
    ],
    diets: [{ key: "vegetarian", kind: "DIET" as const, label: "Vegetarian" }],
  };
  const withFood = (...lines: string[]) => readRoster([`${HEADER},allergies,diets,food_note`, ...lines].join("\n"), { ...opts, foodOptions });

  it("are optional: without them, rows carry no food values and nothing changes", () => {
    const { rows } = read("A B,a@team1619.test,member,Fabrication,,,,");
    expect(rows[0]).not.toHaveProperty("allergens");
    expect(rows[0]).not.toHaveProperty("diets");
    expect(diffRoster([person({ allergens: ["peanuts"] })], rows).unchanged).toBe(1);
  });

  it("read diets and allergies from the team's lists by name, and the note", () => {
    const r = withFood('A B,a@team1619.test,member,Fabrication,,,,,peanuts; Tree Nuts,vegetarian,"severe, carries an EpiPen"');
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({ allergens: ["peanuts", "tree-nuts"], diets: ["vegetarian"], foodNote: "severe, carries an EpiPen" });
    expect(diffRoster([person({})], r.rows).update[0].changes).toEqual(["allergies or diets"]);
  });

  it("report an allergy or diet they can't read, with its line", () => {
    const r = withFood("A B,a@team1619.test,member,Fabrication,,,,,gluten,,");
    expect(r.errors).toEqual([{ line: 2, message: 'Unknown allergy: "gluten".' }]);
  });

  it("leave alone someone who set their own in the app", () => {
    const r = withFood("A B,a@team1619.test,member,Fabrication,,,,,peanuts,,");
    expect(diffRoster([person({ foodChosen: true })], r.rows).unchanged).toBe(1);
  });
});
