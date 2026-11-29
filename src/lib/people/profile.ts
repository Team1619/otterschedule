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
