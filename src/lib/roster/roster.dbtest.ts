/**
 * Roster import against the real database (fake data). Builds the CSV from the seeded roster,
 * changes it, applies it, and restores the original roster at the end.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db";
import { applyRoster, currentRoster, RosterRefusal } from "./apply";
import { readRoster, type CurrentPerson } from "./csv";
import { loadFoodOptions } from "@/lib/food-options";
import type { FoodOptions } from "@/lib/rules/food";

let seasonId: string;
let original: CurrentPerson[];
let subteamNames: string[];
let foodOptions: FoodOptions;
const opts = () => ({ subteamNames, emailDomains: ["team1619.test"], foodOptions });

const HEADER = "name,email,kind,primary_subteam,secondary_subteams,lead_role,planner,meal_coordinator";
const role = (r: string) => ({ NONE: "", LEAD: "lead", ASSISTANT_LEAD: "assistant lead", LEAD_MENTOR: "lead mentor" })[r] ?? "";
function toCsv(people: CurrentPerson[]): string {
  const line = (p: CurrentPerson) => {
    const primary = p.memberships.find((m) => m.isPrimary);
    const secondary = p.memberships.filter((m) => !m.isPrimary).map((m) => m.subteam);
    return [p.rosterName, p.email, p.kind.toLowerCase(), primary?.subteam ?? "", secondary.join(";"), role(primary?.role ?? "NONE"), p.isPlanner ? "yes" : "", p.isMealCoordinator ? "yes" : ""]
      .map((v) => (v.includes(",") ? `"${v}"` : v))
      .join(",");
  };
  return [HEADER, ...people.map(line)].join("\n");
}
const rowsOf = (csv: string) => {
  const r = readRoster(csv, opts());
  expect(r.errors).toEqual([]);
  return r.rows;
};

beforeAll(async () => {
  seasonId = (await prisma.season.findFirstOrThrow({ where: { isActive: true } })).id;
  subteamNames = (await prisma.subteam.findMany({ where: { seasonId } })).map((s) => s.name);
  foodOptions = await loadFoodOptions(prisma);
  original = (await currentRoster(prisma, seasonId)).filter((p) => p.active);
});

// Every test starts from the original roster, whatever the previous one changed.
beforeEach(async () => {
  await applyRoster(prisma, { seasonId, rows: rowsOf(toCsv(original)), actor: { id: null }, allowLargeDeactivation: true });
});

afterAll(async () => {
  await applyRoster(prisma, { seasonId, rows: rowsOf(toCsv(original)), actor: { id: null }, allowLargeDeactivation: true });
  await prisma.person.deleteMany({ where: { email: "new.person@team1619.test" } });
  await prisma.signup.deleteMany({ where: { id: { startsWith: "roster-test" } } });
  await prisma.$disconnect();
});

describe("roster import", () => {
  it("leaves team leads alone without the column, sets them with it, and a new mentor loses it", async () => {
    const lead = original.find((x) => x.kind === "MEMBER")!;
    const flag = async () => (await prisma.person.findUniqueOrThrow({ where: { id: lead.id } })).isTeamLead;
    const apply = (people: CurrentPerson[], teamLead?: boolean) =>
      applyRoster(prisma, {
        seasonId,
        rows: rowsOf(toCsv(people)).map((r) => (r.email === lead.email && teamLead !== undefined ? { ...r, teamLead } : r)),
        actor: { id: null },
        allowLargeDeactivation: true,
      });
    try {
      await apply(original, true);
      expect(await flag()).toBe(true);
      await apply(original.map((p) => (p.id === lead.id ? { ...p, rosterName: "Renamed Person" } : p)));
      expect(await flag()).toBe(true);
      await apply(original.map((p) => (p.id === lead.id ? { ...p, kind: "MENTOR", memberships: p.memberships.map((m) => ({ ...m, role: "NONE" as const })) } : p)));
      expect(await flag()).toBe(false);
    } finally {
      await prisma.person.update({ where: { id: lead.id }, data: { isTeamLead: lead.isTeamLead } });
    }
  });

  it("sets diets and allergies from the food columns, but not for someone who set their own in the app", async () => {
    const [p, q] = original.filter((x) => x.kind === "MEMBER" && !x.foodChosen);
    const food = (x: CurrentPerson) => (x.id === p.id ? "peanuts; tree nuts,vegetarian,Severe" : x.id === q.id ? "milk,," : ",,");
    const csv = toCsv(original)
      .split("\n")
      .map((l, i) => (i === 0 ? `${l},allergies,diets,food_note` : `${l},${food(original[i - 1])}`))
      .join("\n");
    try {
      await prisma.person.update({ where: { id: q.id }, data: { allergens: ["eggs"], diets: [], foodNote: null, foodChosen: true } });
      await applyRoster(prisma, { seasonId, rows: rowsOf(csv), actor: { id: null }, allowLargeDeactivation: true });
      const got = await prisma.person.findMany({ where: { id: { in: [p.id, q.id] } }, select: { id: true, allergens: true, diets: true, foodNote: true } });
      expect(got.find((x) => x.id === p.id)).toMatchObject({ allergens: ["peanuts", "tree-nuts"], diets: ["vegetarian"], foodNote: "Severe" });
      expect(got.find((x) => x.id === q.id)).toMatchObject({ allergens: ["eggs"], diets: [], foodNote: null });
      // Never in the audit log.
      const rows = await prisma.auditLog.findMany({ where: { entityId: p.id, action: "roster-update" }, orderBy: { createdAt: "desc" }, take: 1 });
      expect(JSON.stringify(rows)).not.toMatch(/peanuts|Severe/);
    } finally {
      // Back to what the seed gave them: the file's blank cells cleared everyone else's too.
      for (const x of original) {
        await prisma.person.update({ where: { id: x.id }, data: { allergens: x.allergens, diets: x.diets, foodNote: x.foodNote, foodChosen: x.foodChosen } });
      }
    }
  });

  it("keeps a preferred name and the subteams a person chose, while the roster name follows the file", async () => {
    const p = original.find((x) => x.kind === "MEMBER" && x.memberships.length === 1 && x.memberships[0].role === "NONE")!;
    const other = subteamNames.find((n) => n !== p.memberships[0].subteam)!;
    const otherId = (await prisma.subteam.findFirstOrThrow({ where: { seasonId, name: other } })).id;
    try {
      await prisma.person.update({ where: { id: p.id }, data: { displayName: "Ace Example", nameChosen: true, subteamsChosen: true } });
      await prisma.subteamMembership.deleteMany({ where: { personId: p.id } });
      await prisma.subteamMembership.create({ data: { personId: p.id, subteamId: otherId, isPrimary: true } });

      const renamed = original.map((x) => (x.id === p.id ? { ...x, rosterName: `${x.rosterName} Renamed` } : x));
      await applyRoster(prisma, { seasonId, rows: rowsOf(toCsv(renamed)), actor: { id: null } });
      const after = await prisma.person.findUniqueOrThrow({
        where: { id: p.id },
        select: { displayName: true, rosterName: true, memberships: { select: { subteam: { select: { name: true } } } } },
      });
      expect(after).toEqual({ displayName: "Ace Example", rosterName: `${p.rosterName} Renamed`, memberships: [{ subteam: { name: other } }] });
    } finally {
      await prisma.person.update({ where: { id: p.id }, data: { displayName: p.rosterName, nameChosen: false, subteamsChosen: false } });
    }
  });

  it("re-importing the current roster changes nothing", async () => {
    const s = await applyRoster(prisma, { seasonId, rows: rowsOf(toCsv(original)), actor: { id: null } });
    expect(s).toEqual({ added: 0, updated: 0, reactivated: 0, deactivated: 0, signupsDropped: 0, shiftsLeftShort: 0 });
  });

  it("deactivates people missing from the file, and drops their upcoming signups", async () => {
    const leaver = original.find((p) => p.kind === "MENTOR" && !p.isPlanner)!;
    const shift = await prisma.shift.findFirstOrThrow({ where: { seasonId, localDate: new Date("2027-03-23T00:00:00Z") } });
    const shift2 = await prisma.shift.findFirstOrThrow({ where: { seasonId, localDate: new Date("2027-03-25T00:00:00Z") } });
    const subteamId = (await prisma.subteamMembership.findFirstOrThrow({ where: { personId: leaver.id, isPrimary: true } })).subteamId;
    await prisma.signup.create({ data: { id: "roster-test-1", personId: leaver.id, shiftId: shift.id, subteamId, createdById: leaver.id } });
    await prisma.signup.create({ data: { id: "roster-test-2", personId: leaver.id, shiftId: shift2.id, subteamId, createdById: leaver.id, status: "DROPPED" } });

    const withNew = toCsv(original.filter((p) => p.id !== leaver.id)) + "\nNew Person,New.Person@team1619.test,member,Fabrication,,,,";
    const s = await applyRoster(prisma, { seasonId, rows: rowsOf(withNew), actor: { id: null } });
    expect(s).toMatchObject({ added: 1, deactivated: 1, signupsDropped: 1, shiftsLeftShort: 1 });

    const gone = await prisma.person.findUniqueOrThrow({ where: { id: leaver.id } });
    expect(gone.active).toBe(false); // never deleted
    expect(await prisma.signup.findUniqueOrThrow({ where: { id: "roster-test-1" } })).toMatchObject({ status: "DROPPED", reasonNote: "Removed from the roster" });
    expect(await prisma.signup.findUniqueOrThrow({ where: { id: "roster-test-2" } })).toMatchObject({ status: "DROPPED" });
    const added = await prisma.person.findUniqueOrThrow({ where: { email: "new.person@team1619.test" }, include: { memberships: true } });
    expect(added).toMatchObject({ kind: "MEMBER", active: true, isPlanner: false });
    expect(added.memberships).toHaveLength(1);

    // Coming back reactivates them.
    const back = await applyRoster(prisma, { seasonId, rows: rowsOf(toCsv(original)), actor: { id: null } });
    expect(back).toMatchObject({ reactivated: 1, deactivated: 1 }); // leaver back, new person out
    expect((await prisma.person.findUniqueOrThrow({ where: { id: leaver.id } })).active).toBe(true);
  });

  it("refuses a file with no planners, or one that removes the importing planner", async () => {
    const noPlanners = original.map((p) => ({ ...p, isPlanner: false }));
    await expect(applyRoster(prisma, { seasonId, rows: rowsOf(toCsv(noPlanners)), actor: { id: null } })).rejects.toThrow(RosterRefusal);
    const [me, other] = original.filter((p) => p.isPlanner);
    const withoutMe = original.map((p) => (p.id === me.id ? { ...p, isPlanner: false } : p));
    await expect(applyRoster(prisma, { seasonId, rows: rowsOf(toCsv(withoutMe)), actor: { id: me.id } })).rejects.toThrow(/your own planner access/);
    expect(other).toBeDefined();
    expect((await prisma.person.findUniqueOrThrow({ where: { id: me.id } })).isPlanner).toBe(true);
  });

  it("refuses a file that deactivates a large part of the roster, unless that is confirmed", async () => {
    const planners = original.filter((p) => p.isPlanner);
    await expect(applyRoster(prisma, { seasonId, rows: rowsOf(toCsv(planners)), actor: { id: null } })).rejects.toThrow(/would deactivate \d+ of \d+ people/);
    expect(await prisma.person.count({ where: { active: true } })).toBe(original.length);
  });

  it("someone who becomes a volunteer loses their upcoming signups; someone moved off a subteam keeps theirs under the new one", async () => {
    const members = original.filter((p) => p.kind === "MEMBER" && p.memberships.length === 1 && p.memberships[0].role === "NONE");
    const [toVolunteer, mover] = members;
    const shift = await prisma.shift.findFirstOrThrow({ where: { seasonId, localDate: new Date("2027-03-30T00:00:00Z") } });
    const subteamOf = async (id: string) => (await prisma.subteamMembership.findFirstOrThrow({ where: { personId: id, isPrimary: true } })).subteamId;
    await prisma.signup.create({ data: { id: "roster-test-v", personId: toVolunteer.id, shiftId: shift.id, subteamId: await subteamOf(toVolunteer.id), createdById: toVolunteer.id } });
    await prisma.signup.create({ data: { id: "roster-test-m", personId: mover.id, shiftId: shift.id, subteamId: await subteamOf(mover.id), createdById: mover.id } });
    const newSubteam = subteamNames.find((n) => n !== mover.memberships[0].subteam)!;

    const changed = original.map((p) => {
      if (p.id === toVolunteer.id) return { ...p, kind: "VOLUNTEER" as const, memberships: [] };
      if (p.id === mover.id) return { ...p, memberships: [{ subteam: newSubteam, isPrimary: true, role: "NONE" as const }] };
      return p;
    });
    await applyRoster(prisma, { seasonId, rows: rowsOf(toCsv(changed)), actor: { id: null } });

    expect((await prisma.signup.findUniqueOrThrow({ where: { id: "roster-test-v" } })).status).toBe("DROPPED");
    const moved = await prisma.signup.findUniqueOrThrow({ where: { id: "roster-test-m" }, include: { subteam: true } });
    expect(moved).toMatchObject({ status: "PLANNED" });
    expect(moved.subteam.name).toBe(newSubteam);
  });

  it("changes lead roles and subteams", async () => {
    const member = original.find((p) => p.kind === "MEMBER" && p.memberships.length === 1 && p.memberships[0].role === "NONE")!;
    const other = subteamNames.find((n) => n !== member.memberships[0].subteam)!;
    const changed = original.map((p) =>
      p.id === member.id ? { ...p, memberships: [{ ...p.memberships[0], role: "ASSISTANT_LEAD" as const }, { subteam: other, isPrimary: false, role: "NONE" as const }] } : p,
    );
    const s = await applyRoster(prisma, { seasonId, rows: rowsOf(toCsv(changed)), actor: { id: null } });
    expect(s.updated).toBe(1);
    const m = await prisma.subteamMembership.findMany({ where: { personId: member.id }, include: { subteam: true } });
    expect(m.map((x) => [x.subteam.name, x.isPrimary, x.role]).sort()).toEqual(
      [[member.memberships[0].subteam, true, "ASSISTANT_LEAD"], [other, false, "NONE"]].sort(),
    );
  });
});
