/**
 * Roster CSV. Pure: parse, validate, and diff against the current
 * roster for the preview. Columns (header row, any order, case-insensitive):
 *   name, email, kind, primary_subteam, secondary_subteams, lead_role, planner, meal_coordinator,
 *   team_lead, admin (optional: without the column, that is left as it is),
 *   allergies, diets, food_note (optional: without a column, that is left as it is)
 * - kind: member | mentor | volunteer ("student" is also accepted and means member, in any
 *   letter case; it is never displayed)
 * - secondary_subteams: separated by ";"
 * - lead_role (on the primary subteam): lead | assistant lead | lead mentor, or blank
 * - planner, meal_coordinator, team_lead, admin: yes or blank
 * - allergies, diets: names from the team's lists (Meals -> Diets and allergies) separated by
 *   ";", e.g. "peanuts; tree nuts", "vegetarian". Not applied to someone who set their own in
 *   the app (foodChosen).
 * Only name, email, role and food data: no other personal details are read.
 */

import { cleanFoodNote, readFoodCell, type FoodOptions } from "@/lib/rules/food";
import { domainList, onTeamDomain } from "./config";

export type Kind = "MEMBER" | "MENTOR" | "VOLUNTEER";
export type LeadRole = "NONE" | "LEAD" | "ASSISTANT_LEAD" | "LEAD_MENTOR";

export interface RosterRow {
  line: number;
  name: string;
  email: string;
  kind: Kind;
  primarySubteam: string | null; // subteam name as in the season
  secondarySubteams: string[];
  leadRole: LeadRole;
  planner: boolean;
  mealCoordinator: boolean;
  /** Undefined when the file has no team_lead column: left as it is. */
  teamLead?: boolean;
  /** Undefined when the file has no admin column: admin rights then stay as they are. */
  admin?: boolean;
  /** Undefined when the file has no such column: left as they are. */
  allergens?: string[];
  diets?: string[];
  foodNote?: string | null;
}

export interface RowError {
  line: number;
  message: string;
}

export const MAX_ROWS = 2000;
const COLUMNS = [
  "name",
  "email",
  "kind",
  "primary_subteam",
  "secondary_subteams",
  "lead_role",
  "planner",
  "meal_coordinator",
  "team_lead",
  "admin",
  "allergies",
  "diets",
  "food_note",
] as const;
const REQUIRED = ["name", "email", "kind"] as const;

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/**
 * A person type typed or uploaded by someone. "student" means the same as "member", in any
 * letter case; the app itself never says "student".
 */
export function parseKind(raw: string): Kind | undefined {
  return ({ member: "MEMBER", student: "MEMBER", mentor: "MENTOR", volunteer: "VOLUNTEER" } as Record<string, Kind>)[
    raw.trim().toLowerCase()
  ];
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, "_");
const yes = (s: string | undefined) => ["yes", "y", "true", "1", "x"].includes((s ?? "").trim().toLowerCase());
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function readRoster(
  text: string,
  opts: { subteamNames: string[]; emailDomains: string[]; foodOptions?: FoodOptions },
): { rows: RosterRow[]; errors: RowError[] } {
  const table = parseCsv(text);
  const errors: RowError[] = [];
  if (table.length === 0) return { rows: [], errors: [{ line: 1, message: "The file is empty." }] };
  const header = table[0].map(norm);
  const col = new Map(header.map((h, i) => [h, i]));
  for (const r of REQUIRED) if (!col.has(r)) errors.push({ line: 1, message: `Missing column "${r}".` });
  const unknown = header.filter((h) => h && !(COLUMNS as readonly string[]).includes(h));
  if (unknown.length) errors.push({ line: 1, message: `Unknown columns: ${unknown.join(", ")}. Expected: ${COLUMNS.join(", ")}.` });
  if (errors.length) return { rows: [], errors };
  if (table.length - 1 > MAX_ROWS) return { rows: [], errors: [{ line: 1, message: `More than ${MAX_ROWS} rows.` }] };

  const subteams = new Map(opts.subteamNames.map((n) => [n.trim().toLowerCase(), n]));
  const domains = opts.emailDomains.map((d) => d.toLowerCase());
  const seen = new Map<string, number>();
  const rows: RosterRow[] = [];

  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const get = (c: string) => (col.has(c) ? (cells[col.get(c)!] ?? "").trim() : "");
    const err = (message: string) => errors.push({ line, message });
    const before = errors.length;

    const name = get("name").replace(/\s+/g, " ");
    const email = get("email").toLowerCase();
    if (!name) err("Name is missing.");
    if (name.length > 100) err("Name is too long.");
    if (!EMAIL.test(email)) err(`"${get("email")}" is not an email address.`);
    else if (!onTeamDomain(email, domains)) err(`${email} is not a ${domainList(domains, "@")} address.`);
    else if (seen.has(email)) err(`${email} is also on line ${seen.get(email)}.`);
    else seen.set(email, line);

    const kindRaw = norm(get("kind"));
    const kind = parseKind(kindRaw);
    if (!kind) err(`Kind must be member, mentor or volunteer (got "${get("kind")}").`);

    const subteam = (raw: string) => {
      const found = subteams.get(raw.trim().toLowerCase());
      if (!found) err(`Unknown subteam "${raw.trim()}".`);
      return found ?? null;
    };
    const primaryRaw = get("primary_subteam");
    const primarySubteam = primaryRaw ? subteam(primaryRaw) : null;
    const secondarySubteams = [
      ...new Set(
        get("secondary_subteams")
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean)
          .map(subteam)
          .filter((s): s is string => s !== null),
      ),
    ];

    const roleRaw = norm(get("lead_role"));
    const leadRole = ({ "": "NONE", lead: "LEAD", assistant_lead: "ASSISTANT_LEAD", lead_mentor: "LEAD_MENTOR" } as Record<string, LeadRole>)[roleRaw];
    if (!leadRole) err(`Lead role must be lead, assistant lead, lead mentor or blank (got "${get("lead_role")}").`);
    const planner = yes(get("planner"));
    const mealCoordinator = yes(get("meal_coordinator"));
    const teamLead = col.has("team_lead") ? yes(get("team_lead")) : undefined;
    const admin = col.has("admin") ? yes(get("admin")) : undefined;
    const food: Pick<RosterRow, "allergens" | "diets" | "foodNote"> = {};
    if (col.has("allergies")) {
      const r = readFoodCell(get("allergies"), opts.foodOptions?.allergies ?? [], "allergy");
      if (r.ok) food.allergens = r.values;
      else err(r.message);
    }
    if (col.has("diets")) {
      const r = readFoodCell(get("diets"), opts.foodOptions?.diets ?? [], "diet");
      if (r.ok) food.diets = r.values;
      else err(r.message);
    }
    if (col.has("food_note")) {
      const r = cleanFoodNote(get("food_note"));
      if (r.ok) food.foodNote = r.note;
      else err(r.message.replace("Anything else", "Food note"));
    }

    if (kind === "VOLUNTEER") {
      if (primaryRaw || secondarySubteams.length) err("Volunteers are not on a subteam.");
      if (leadRole && leadRole !== "NONE") err("Volunteers have no lead role.");
    } else if (kind) {
      if (!primaryRaw) err("A primary subteam is required for members and mentors.");
      if (primarySubteam && secondarySubteams.includes(primarySubteam)) err("A secondary subteam repeats the primary one.");
      if (leadRole === "LEAD_MENTOR" && kind !== "MENTOR") err("Only a mentor can be a lead mentor.");
    }
    // Planners see everyone's drop reasons and emails: mentors only.
    if (planner && kind !== "MENTOR") err("Only mentors can be planners.");
    if (teamLead && kind !== "MEMBER") err("Only members can be team leads. Mentors already see every member.");

    if (errors.length === before && kind && leadRole) {
      rows.push({
        line,
        name,
        email,
        kind,
        primarySubteam,
        secondarySubteams,
        leadRole,
        planner,
        mealCoordinator,
        ...(teamLead === undefined ? {} : { teamLead }),
        ...(admin === undefined ? {} : { admin }),
        ...food,
      });
    }
  });
  return { rows, errors };
}

// --- Preview -------------------------------------------------------------------------------

export interface CurrentPerson {
  id: string;
  email: string;
  displayName: string;
  /** The roster's name for the person; displayName may be their own preferred name. */
  rosterName: string;
  /** The person chose their own name or subteams in Settings: an import leaves those alone. */
  nameChosen: boolean;
  subteamsChosen: boolean;
  kind: Kind;
  active: boolean;
  /** Signed up themselves, waiting for approval: an import never deactivates them. */
  pending: boolean;
  isPlanner: boolean;
  isMealCoordinator: boolean;
  isTeamLead: boolean;
  isAdmin: boolean;
  allergens: string[];
  diets: string[];
  foodNote: string | null;
  /** Set their own diets and food allergies in the app (or a planner did): an import leaves those alone. */
  foodChosen: boolean;
  /** Memberships in the active season, by subteam name. */
  memberships: { subteam: string; isPrimary: boolean; role: LeadRole }[];
}

export interface RosterDiff {
  add: RosterRow[];
  update: { row: RosterRow; person: CurrentPerson; changes: string[] }[];
  reactivate: { row: RosterRow; person: CurrentPerson }[];
  deactivate: CurrentPerson[];
  unchanged: number;
}

function membershipsOf(row: RosterRow) {
  return [
    ...(row.primarySubteam ? [{ subteam: row.primarySubteam, isPrimary: true, role: row.leadRole }] : []),
    ...row.secondarySubteams.map((s) => ({ subteam: s, isPrimary: false, role: "NONE" as LeadRole })),
  ];
}

const memKey = (m: { subteam: string; isPrimary: boolean; role: string }) => `${m.subteam}|${m.isPrimary}|${m.role}`;

export function diffRoster(current: CurrentPerson[], rows: RosterRow[]): RosterDiff {
  const byEmail = new Map(current.map((p) => [p.email.toLowerCase(), p]));
  const inFile = new Set(rows.map((r) => r.email));
  const d: RosterDiff = { add: [], update: [], reactivate: [], deactivate: [], unchanged: 0 };
  for (const row of rows) {
    const p = byEmail.get(row.email);
    if (!p) {
      d.add.push(row);
      continue;
    }
    const changes: string[] = [];
    if (p.rosterName !== row.name) changes.push(`name ${p.rosterName} → ${row.name}`);
    if (p.kind !== row.kind) changes.push(`kind ${p.kind.toLowerCase()} → ${row.kind.toLowerCase()}`);
    if (p.isPlanner !== row.planner) changes.push(row.planner ? "becomes a planner" : "no longer a planner");
    if (p.isMealCoordinator !== row.mealCoordinator) changes.push(row.mealCoordinator ? "becomes meal coordinator" : "no longer meal coordinator");
    if (row.teamLead !== undefined && p.isTeamLead !== row.teamLead) changes.push(row.teamLead ? "becomes a team lead" : "no longer a team lead");
    if (row.admin !== undefined && p.isAdmin !== row.admin) changes.push(row.admin ? "becomes an admin" : "no longer an admin");
    const a = p.memberships.map(memKey).sort().join(",");
    const b = membershipsOf(row).map(memKey).sort().join(",");
    // Subteams the person set themselves stay, unless they stop being a member or mentor.
    if (a !== b && (!p.subteamsChosen || row.kind === "VOLUNTEER")) changes.push("subteams or lead role");
    if (foodChanges(p, row)) changes.push("allergies or diets");
    if (p.pending) changes.push("approved through the roster");
    if (!p.active) d.reactivate.push({ row, person: p });
    if (changes.length) d.update.push({ row, person: p, changes });
    else if (p.active) d.unchanged++;
  }
  for (const p of current) if (p.active && !p.pending && !inFile.has(p.email.toLowerCase())) d.deactivate.push(p);
  return d;
}

/** The food fields this row would set on the person: none when they set their own, or the file has no such columns. */
export function foodFromRow(p: Pick<CurrentPerson, "foodChosen"> | undefined, row: RosterRow): Partial<Pick<RosterRow, "allergens" | "diets" | "foodNote">> {
  if (p?.foodChosen) return {};
  return {
    ...(row.allergens === undefined ? {} : { allergens: row.allergens }),
    ...(row.diets === undefined ? {} : { diets: row.diets }),
    ...(row.foodNote === undefined ? {} : { foodNote: row.foodNote }),
  };
}

function foodChanges(p: CurrentPerson, row: RosterRow): boolean {
  const f = foodFromRow(p, row);
  return (
    (f.allergens !== undefined && f.allergens.join() !== p.allergens.join()) ||
    (f.diets !== undefined && f.diets.join() !== p.diets.join()) ||
    (f.foodNote !== undefined && f.foodNote !== p.foodNote)
  );
}

/**
 * A file that deactivates a large part of the roster is usually the wrong file. Deactivating
 * drops people's upcoming signups, which re-adding them does not bring back, so the import
 * asks for an explicit confirmation above this size.
 */
export function isLargeDeactivation(deactivating: number, activeBefore: number): boolean {
  return deactivating > Math.max(5, Math.floor(activeBefore * 0.2));
}

export { membershipsOf };
