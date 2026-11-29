/**
 * Fake roster for development and tests. Every name and email here is made up; emails use
 * the reserved .test domain so they can never belong to a real person.
 * Pure and deterministic, so tests can check its shape.
 */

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
  approvedBy: string | null;
  memberships: SeedMembership[];
}

/** Handbook subteams (Sept 9, 2026), plus Drive Team. */
/** Member targets per shift for the four core subteams: minimum 2, goal 4, optimal 5, cap 7. */
export const CORE_TARGETS = { memberMin: 2, memberGoal: 4, memberOptimal: 5, memberCap: 7 };

export const SUBTEAMS: SeedSubteam[] = [
  { name: "Hardware Design", assistantLeadRequired: true, requiredSkills: [], ...CORE_TARGETS },
  { name: "Assembly and Integration", assistantLeadRequired: true, requiredSkills: [], ...CORE_TARGETS },
  {
    name: "Fabrication",
    assistantLeadRequired: true,
    requiredSkills: ["ProtoTRAK", "Lathe", "Atrump", "ENCY", "Knee mill", "Miltronics"],
    ...CORE_TARGETS,
  },
  { name: "Robot Software", assistantLeadRequired: true, requiredSkills: [], ...CORE_TARGETS },
  { name: "Applications Software", assistantLeadRequired: false, requiredSkills: [] },
  { name: "Construction", assistantLeadRequired: false, requiredSkills: [] },
  { name: "Strategy", assistantLeadRequired: false, requiredSkills: [] },
  { name: "Systems", assistantLeadRequired: false, requiredSkills: [] },
  { name: "Administrative", assistantLeadRequired: false, requiredSkills: [] },
  { name: "Outreach", assistantLeadRequired: false, requiredSkills: [] },
  { name: "Engagement", assistantLeadRequired: false, requiredSkills: [] },
  { name: "Drive Team", assistantLeadRequired: false, requiredSkills: [] },
];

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

  return people;
}

/** The example 2026–27 season. */
export const SEASON = {
  name: "2026–27 Build Season",
  isActive: true,
  timeZone: "America/Denver",
  kickoff: new Date("2027-01-09T00:00:00Z"),
  startDate: new Date("2027-01-09T00:00:00Z"),
  // Tue May 4, 2027: one meeting the Tuesday after the World Championship.
  endDate: new Date("2027-05-04T00:00:00Z"),
  // Dec 1, 2026 00:00 MST and Dec 31, 2026 23:59:59 MST (UTC-7).
  signupOpens: new Date("2026-12-01T07:00:00Z"),
  signupDeadline: new Date("2027-01-01T06:59:59Z"),
};

// --- 2026–27 calendar ---

export interface SeedTemplate {
  name: string;
  type: "WORK_SHIFT" | "LEADS_MEETING";
  /** 0 = Sunday ... 6 = Saturday */
  weekdays: number[];
  startTime: string;
  endTime: string;
  code: "M" | "A" | "E" | null;
  meals: ("LUNCH" | "DINNER")[];
}

/** The nine regular shifts a week. Wednesdays have no template: no meeting for subteams. */
export const WORK_TEMPLATES: SeedTemplate[] = [
  { name: "Weekday evening", type: "WORK_SHIFT", weekdays: [1, 2, 4, 5], startTime: "18:00", endTime: "21:00", code: "E", meals: [] },
  { name: "Saturday morning", type: "WORK_SHIFT", weekdays: [6], startTime: "09:00", endTime: "13:00", code: "M", meals: ["LUNCH"] },
  { name: "Saturday afternoon", type: "WORK_SHIFT", weekdays: [6], startTime: "12:00", endTime: "17:00", code: "A", meals: ["LUNCH"] },
  { name: "Saturday evening", type: "WORK_SHIFT", weekdays: [6], startTime: "16:00", endTime: "21:00", code: "E", meals: ["DINNER"] },
  { name: "Sunday afternoon", type: "WORK_SHIFT", weekdays: [0], startTime: "13:00", endTime: "17:00", code: "A", meals: [] },
  { name: "Sunday evening", type: "WORK_SHIFT", weekdays: [0], startTime: "16:00", endTime: "21:00", code: "E", meals: ["DINNER"] },
];

export interface SeedSpecialRange {
  type: "NO_MEETING" | "FULL_DAY";
  from: string;
  to: string;
  /** No meeting: may be blank (the day reads plain "No shifts"). Competitions use the name only. */
  label: string;
  /** Full days only: whether lunch and dinner are served (default on; off for spring break). */
  mealsServed?: boolean;
}

/**
 * Special dates. The season ends Tue May 4: the Worlds
 * blackout runs Tue Apr 27 – Sun May 2, Mon May 3 has no meeting, and Tue May 4 is a normal
 * evening shift. Mon Apr 26 is a full day, the last meeting before Worlds.
 */
export const SPECIAL_DATE_RANGES: SeedSpecialRange[] = [
  { type: "FULL_DAY", from: "2027-01-10", to: "2027-01-10", label: "Sunday after kickoff" },
  { type: "FULL_DAY", from: "2027-01-18", to: "2027-01-18", label: "Martin Luther King Jr. Day" },
  { type: "FULL_DAY", from: "2027-02-12", to: "2027-02-12", label: "Non-student contact day" },
  { type: "FULL_DAY", from: "2027-02-15", to: "2027-02-15", label: "Presidents' Day" },
  { type: "NO_MEETING", from: "2027-03-02", to: "2027-03-08", label: "Lake Superior Regional" },
  { type: "FULL_DAY", from: "2027-03-15", to: "2027-03-19", label: "Spring break", mealsServed: false },
  { type: "NO_MEETING", from: "2027-04-07", to: "2027-04-10", label: "Denver Regional" },
  { type: "FULL_DAY", from: "2027-04-26", to: "2027-04-26", label: "Non-student contact day; last meeting before Worlds" },
  { type: "NO_MEETING", from: "2027-04-27", to: "2027-05-02", label: "World Championship" },
  { type: "NO_MEETING", from: "2027-05-03", to: "2027-05-03", label: "" },
];

export function expandSpecialDates(ranges: SeedSpecialRange[] = SPECIAL_DATE_RANGES) {
  const out: { type: SeedSpecialRange["type"]; date: string; label: string; mealsServed: boolean }[] = [];
  for (const r of ranges) {
    for (let d = new Date(`${r.from}T00:00:00Z`); d <= new Date(`${r.to}T00:00:00Z`); d = new Date(d.getTime() + 86_400_000)) {
      out.push({ type: r.type, date: d.toISOString().slice(0, 10), label: r.label, mealsServed: r.mealsServed ?? true });
    }
  }
  return out;
}
