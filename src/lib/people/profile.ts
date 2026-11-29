/**
 * What a person can change about themselves in Settings. Pure.
 */
import { detectImageType } from "@/lib/brand/validate";

const oneLine = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "");

/** A preferred name, or null to go back to the roster's name. */
export function cleanPreferredName(v: unknown): { ok: true; name: string | null } | { ok: false; message: string } {
  const s = oneLine(v);
  if (s.length > 60) return { ok: false, message: "Name: 60 characters at most." };
  return { ok: true, name: s || null };
}

export function cleanPronouns(v: unknown): { ok: true; pronouns: string | null } | { ok: false; message: string } {
  const s = oneLine(v);
  if (s.length > 30) return { ok: false, message: "Pronouns: 30 characters at most." };
  return { ok: true, pronouns: s || null };
}

/** "Avery Example (they/them)" where pronouns are set. */
export function withPronouns(name: string, pronouns: string | null | undefined): string {
  return pronouns ? `${name} (${pronouns})` : name;
}

export interface Membership {
  subteamId: string;
  isPrimary: boolean;
  role: "NONE" | "LEAD" | "ASSISTANT_LEAD" | "LEAD_MENTOR";
}

/**
 * A person's own subteam change: one primary, any secondary ones, all from the active
 * season. A subteam where they hold a lead role stays theirs; only a planner (through the
 * roster) changes lead roles.
 */
export function planSubteams(input: {
  current: Membership[];
  seasonSubteamIds: string[];
  primary: string;
  secondary: string[];
}): { ok: true; primary: string; secondary: string[] } | { ok: false; message: string } {
  const { current, seasonSubteamIds, primary } = input;
  if (!seasonSubteamIds.includes(primary)) return { ok: false, message: "Pick a primary subteam." };
  const secondary = [...new Set(input.secondary)].filter((id) => id !== primary);
  if (secondary.some((id) => !seasonSubteamIds.includes(id))) return { ok: false, message: "That subteam is not in this season." };
  const wanted = new Set([primary, ...secondary]);
  const leading = current.filter((m) => m.role !== "NONE" && !wanted.has(m.subteamId));
  if (leading.length) return { ok: false, message: "You can't leave a subteam you lead. Ask a planner to change lead roles." };
  return { ok: true, primary, secondary };
}

export const MAX_PHOTO_BYTES = 1024 * 1024;
export type PhotoType = "image/png" | "image/jpeg" | "image/webp";

/** A picture: PNG, JPEG or WebP by its bytes (never SVG), 1 MB at most. */
export function validatePhoto(bytes: Uint8Array): { ok: true; contentType: PhotoType } | { ok: false; message: string } {
  if (bytes.length === 0) return { ok: false, message: "Choose a picture." };
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, message: "The picture is larger than 1 MB. Use a smaller one." };
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ok: true, contentType: "image/jpeg" };
  const t = detectImageType(bytes);
  if (t === "image/png" || t === "image/webp") return { ok: true, contentType: t };
  return { ok: false, message: "Use a PNG, JPEG or WebP picture." };
}

/** Two letters for someone without a picture. */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export type Kind = "MEMBER" | "MENTOR" | "VOLUNTEER";
export type LeadRole = Membership["role"];

/**
 * What someone says about themselves at onboarding (or asks for in Settings): their kind and
 * a lead role on their primary subteam. These are requests a planner approves; nobody picks
 * planner, meal coordinator or admin. A lead mentor is a mentor; a lead or assistant lead is
 * a member; volunteers hold no subteam and no lead role.
 */
export function planRoleRequest(input: {
  kind: string;
  leadRole: string;
}): { ok: true; kind: Kind; leadRole: LeadRole } | { ok: false; message: string } {
  const kind = (["MEMBER", "MENTOR", "VOLUNTEER"] as const).find((k) => k === input.kind);
  if (!kind) return { ok: false, message: "Pick member, mentor or volunteer." };
  const leadRole = (["NONE", "LEAD", "ASSISTANT_LEAD", "LEAD_MENTOR"] as const).find((r) => r === (input.leadRole || "NONE"));
  if (!leadRole) return { ok: false, message: "Pick a lead role, or none." };
  if (kind === "VOLUNTEER" && leadRole !== "NONE") return { ok: false, message: "Volunteers hold no lead role." };
  if (kind === "MENTOR" && (leadRole === "LEAD" || leadRole === "ASSISTANT_LEAD")) {
    return { ok: false, message: "Mentors lead a subteam as lead mentor." };
  }
  if (kind === "MEMBER" && leadRole === "LEAD_MENTOR") return { ok: false, message: "A lead mentor is a mentor." };
  return { ok: true, kind, leadRole };
}

/**
 * What changes for a person already on the team when they ask for a kind or lead role: the
 * request only when it differs from what they have (null: nothing to ask).
 */
export function roleChanges(current: { kind: Kind; leadRole: LeadRole }, wanted: { kind: Kind; leadRole: LeadRole }) {
  return {
    requestedKind: wanted.kind !== current.kind ? wanted.kind : null,
    requestedRole: wanted.leadRole !== current.leadRole ? wanted.leadRole : null,
  };
}

export const KIND_WORD: Record<Kind, string> = { MEMBER: "Member", MENTOR: "Mentor", VOLUNTEER: "Volunteer" };
export const LEAD_WORD: Record<LeadRole, string> = { NONE: "No lead role", LEAD: "Lead", ASSISTANT_LEAD: "Assistant lead", LEAD_MENTOR: "Lead mentor" };

/**
 * An admin's edit of someone's subteams: each current subteam kept or removed, with its lead
 * role; one primary; optionally one more subteam added. Volunteers are on none. Every lead
 * role must fit the kind. Pure.
 */
export function planAdminSubteams(input: {
  kind: Kind;
  seasonSubteamIds: string[];
  rows: { subteamId: string; remove: boolean; role: string }[];
  primary: string;
  add: string;
}): { ok: true; memberships: { subteamId: string; isPrimary: boolean; role: LeadRole }[] } | { ok: false; message: string } {
  const kept = input.rows.filter((r) => !r.remove);
  const ids = new Set(kept.map((r) => r.subteamId));
  const list: { subteamId: string; role: string }[] = [...kept];
  if (input.add && !ids.has(input.add)) list.push({ subteamId: input.add, role: "NONE" });
  if (list.some((m) => !input.seasonSubteamIds.includes(m.subteamId))) return { ok: false, message: "That subteam is not in this season." };
  if (input.kind === "VOLUNTEER") {
    return list.length ? { ok: false, message: "Volunteers are on no subteam. Change their kind first, or remove the subteams." } : { ok: true, memberships: [] };
  }
  if (list.length === 0) return { ok: true, memberships: [] };
  const primary = list.some((m) => m.subteamId === input.primary) ? input.primary : list[0].subteamId;
  const memberships: { subteamId: string; isPrimary: boolean; role: LeadRole }[] = [];
  for (const m of list) {
    const fit = planRoleRequest({ kind: input.kind, leadRole: m.role });
    if (!fit.ok) return { ok: false, message: fit.message };
    memberships.push({ subteamId: m.subteamId, isPrimary: m.subteamId === primary, role: fit.leadRole });
  }
  return { ok: true, memberships };
}
