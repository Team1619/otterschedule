/**
 * Fake roster for development and tests. Every name and email here is made up; emails use
 * the reserved .test domain so they can never belong to a real person.
 * Deterministic, so tests can check its shape.
 */
import { readFileSync } from "node:fs";
import { parseSeasonConfig, seasonRow, specialDateRows, type SeasonConfig } from "../src/lib/season-config";

export type Kind = "MEMBER" | "MENTOR" | "VOLUNTEER";
export type Role = "NONE" | "LEAD" | "ASSISTANT_LEAD" | "LEAD_MENTOR";

export interface SeedSubteam {
  name: string;
  assistantLeadRequired: boolean;
  requiredSkills: string[];
  memberMin?: number;
  memberGoal?: number;
  memberOptimal?: number;
  memberCap?: number;
}

export interface SeedMembership {
  subteam: string;
  isPrimary: boolean;
  role: Role;
}

export interface SeedPerson {
  displayName: string;
  email: string;
  kind: Kind;
  isPlanner: boolean;
  isMealCoordinator: boolean;
  isTeamLead?: boolean;
  isAdmin?: boolean;
  approvedBy: string | null;
  memberships: SeedMembership[];
  /** FoodOption keys: the lists the migration starts with. */
  allergens?: string[];
  diets?: string[];
  foodNote?: string;
}

/** Made-up food needs, handed out in turn to every fourth member and mentor. */
const FAKE_FOOD: Pick<SeedPerson, "allergens" | "diets" | "foodNote">[] = [
  { allergens: ["peanuts", "tree-nuts"], foodNote: "Severe: carries an EpiPen" },
  { diets: ["vegetarian"] },
  { allergens: ["milk"] },
  { diets: ["gluten-free"], allergens: ["wheat"] },
  { diets: ["halal"] },
  { allergens: ["sesame"], diets: ["vegan"] },
  { allergens: ["shellfish", "fish"] },
];

/**
 * The example season: Team 1619's 2026–27 build season, from config/examples/team-1619/season.json.
 * The dev seed and the tests use it; production seasons come from each team's own file.
 */
const config = (() => {
  const raw = JSON.parse(readFileSync(new URL("../config/examples/team-1619/season.json", import.meta.url), "utf8"));
  const r = parseSeasonConfig(raw);
  if (!r.ok) throw new Error(`Example season config is invalid:\n${r.errors.join("\n")}`);
  return r.config;
})();
export const EXAMPLE_SEASON_CONFIG: SeasonConfig = config;

export const SUBTEAMS: SeedSubteam[] = config.subteams.map((s) => ({
  name: s.name,
  assistantLeadRequired: s.assistantLeadRequired,
  requiredSkills: s.requiredSkills,
  ...(s.memberTargets
    ? { memberMin: s.memberTargets.min, memberGoal: s.memberTargets.goal, memberOptimal: s.memberTargets.optimal, memberCap: s.memberTargets.cap }
    : {}),
}));

/** Subteams that get an assistant lead in the fake data: the required four plus two more. */
const WITH_ASSISTANT = new Set([
  ...SUBTEAMS.filter((s) => s.assistantLeadRequired).map((s) => s.name),
  "Construction",
  "Outreach",
]);

const FIRST = [
  "Avery", "Blake", "Casey", "Devon", "Emery", "Finley", "Gray", "Harper", "Indigo", "Jules",
  "Kai", "Lane", "Marlow", "Noor", "Oakley", "Parker", "Quinn", "Reese", "Sage", "Tatum",
  "Umber", "Vale", "Wren", "Xen", "Yael", "Zion", "Arden", "Briar", "Cove", "Dell",
  "Ellis", "Fern", "Gale", "Hollis", "Ivo", "Jory", "Kit", "Lark", "Merit", "Nash",
  "Orion", "Pax", "Rowan", "Sol", "Teal", "Uma", "Vesper", "Wynn", "Yarrow", "Zephyr",
  "Ash", "Bay", "Cyan", "Dune", "Echo",
];
const LAST = [
  "Testwell", "Mockford", "Fakeley", "Samplesby", "Dummett", "Placeholt", "Stubbins", "Fixturo",
  "Seedman", "Demoray", "Lorem", "Ipsumo", "Proxley", "Shamway", "Pretendo",
];

function fakeName(i: number): { displayName: string; email: string } {
  const first = FIRST[i % FIRST.length];
  const last = LAST[(i * 7) % LAST.length];
  return {
    displayName: `${first} ${last}`,
    email: `${first}.${last}`.toLowerCase() + "@team1619.test",
  };
}

export const MEMBER_COUNT = 40;
export const MENTOR_COUNT = 12;
export const PLANNER_COUNT = 2;

export function buildRoster(): SeedPerson[] {
  const people: SeedPerson[] = [];
  let n = 0;
  const next = () => fakeName(n++);
  const names = SUBTEAMS.map((s) => s.name);
  const regular = names.filter((s) => s !== "Drive Team");

  // Members: a lead for every subteam, assistant leads where listed, the rest with no lead role.
  const members: SeedPerson[] = [];
  const addMember = (primary: string, role: Role) =>
    members.push({
      ...next(),
      kind: "MEMBER",
      isPlanner: false,
      isMealCoordinator: false,
      approvedBy: null,
      memberships: [{ subteam: primary, isPrimary: true, role }],
    });
  for (const s of names) addMember(s, "LEAD");
  for (const s of names) if (WITH_ASSISTANT.has(s)) addMember(s, "ASSISTANT_LEAD");
  for (let i = 0; members.length < MEMBER_COUNT; i++) addMember(regular[i % regular.length], "NONE");

  // Some members also join a second subteam; a few are on Drive Team as their secondary.
  const withoutLeadRole = members.filter((p) => p.memberships[0].role === "NONE");
  withoutLeadRole.forEach((p, i) => {
    if (i % 3 !== 0) return;
    const primary = p.memberships[0].subteam;
    const secondary = i % 2 === 0 ? "Drive Team" : regular[(regular.indexOf(primary) + 5) % regular.length];
    p.memberships.push({ subteam: secondary, isPrimary: false, role: "NONE" });
  });
  // One member in a team-wide leadership role (a captain, say), with no subteam lead role.
  members[members.length - 1].isTeamLead = true;
  people.push(...members);

  // Mentors: one lead mentor per subteam (approved before joining; YPP is not tracked).
  for (let i = 0; i < MENTOR_COUNT; i++) {
    people.push({
      ...next(),
      kind: "MENTOR",
      isPlanner: false,
      isMealCoordinator: false,
      approvedBy: "Fake FIRST Lead Mentor",
      memberships: [{ subteam: names[i % names.length], isPrimary: true, role: "LEAD_MENTOR" }],
    });
  }

  // Planners are mentors with the planner flag.
  const plannerHomes = ["Systems", "Administrative"];
  for (let i = 0; i < PLANNER_COUNT; i++) {
    people.push({
      ...next(),
      kind: "MENTOR",
      isPlanner: true,
      isMealCoordinator: false,
      approvedBy: "Fake FIRST Lead Mentor",
      memberships: [{ subteam: plannerHomes[i % plannerHomes.length], isPrimary: true, role: "NONE" }],
    });
  }

  // Meal coordinator: a parent volunteer. Cannot sign up; never counts as a mentor.
  people.push({
    ...next(),
    kind: "VOLUNTEER",
    isPlanner: false,
    isMealCoordinator: true,
    approvedBy: null,
    memberships: [],
  });

  people.filter((p) => p.kind !== "VOLUNTEER").forEach((p, i) => {
    if (i % 4 === 1) Object.assign(p, FAKE_FOOD[Math.floor(i / 4) % FAKE_FOOD.length]);
  });

  people.push(DEV_ADMIN);
  return people;
}

/**
 * Admin: a parent volunteer who runs the server. Runs the app, sees nobody's data. Fixed so a
 * dev database seeded before admins existed gets it too (seed.ts adds it when missing).
 */
export const DEV_ADMIN: SeedPerson = {
  displayName: "Rowan Serverly",
  email: "rowan.serverly@team1619.test",
  kind: "VOLUNTEER",
  isPlanner: false,
  isMealCoordinator: false,
  isAdmin: true,
  approvedBy: null,
  memberships: [],
};

/** The example season's Season row (dates, time zone and rules). */
export const SEASON = { ...seasonRow(config), isActive: true };

/** The example season's shift templates. */
export const WORK_TEMPLATES = config.templates;

/** The example season's special dates, one row per date. */
export function expandSpecialDates() {
  return specialDateRows(config);
}
