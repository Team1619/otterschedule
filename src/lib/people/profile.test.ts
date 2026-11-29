import { describe, expect, it } from "vitest";
import { cleanPreferredName, cleanPronouns, initialsOf, planAdminSubteams, planRoleRequest, planSubteams, roleChanges, validatePhoto, withPronouns } from "./profile";

describe("name and pronouns", () => {
  it("cleans a preferred name; blank goes back to the roster's", () => {
    expect(cleanPreferredName("  Ace\n  Example ")).toEqual({ ok: true, name: "Ace Example" });
    expect(cleanPreferredName("   ")).toEqual({ ok: true, name: null });
    expect(cleanPreferredName("x".repeat(61))).toEqual({ ok: false, message: "Name: 60 characters at most." });
  });

  it("cleans pronouns, and shows them after a name", () => {
    expect(cleanPronouns(" they / them ")).toEqual({ ok: true, pronouns: "they / them" });
    expect(cleanPronouns("")).toEqual({ ok: true, pronouns: null });
    expect(cleanPronouns("x".repeat(31)).ok).toBe(false);
    expect(withPronouns("Avery Example", "they/them")).toBe("Avery Example (they/them)");
    expect(withPronouns("Avery Example", null)).toBe("Avery Example");
  });

  it("makes initials", () => {
    expect(initialsOf("avery   example person")).toBe("AE");
    expect(initialsOf("Rowan")).toBe("R");
  });
});

describe("choosing subteams", () => {
  const season = ["fab", "drive", "soft"];
  it("takes one primary and any secondary subteams from the season", () => {
    expect(planSubteams({ current: [], seasonSubteamIds: season, primary: "drive", secondary: ["fab", "drive", "fab"] })).toEqual({
      ok: true,
      primary: "drive",
      secondary: ["fab"],
    });
  });

  it("refuses a subteam outside the season, or no primary", () => {
    expect(planSubteams({ current: [], seasonSubteamIds: season, primary: "", secondary: [] }).ok).toBe(false);
    expect(planSubteams({ current: [], seasonSubteamIds: season, primary: "fab", secondary: ["other"] }).ok).toBe(false);
  });

  it("keeps a subteam the person leads, as primary or secondary", () => {
    const current = [{ subteamId: "fab", isPrimary: true, role: "LEAD" as const }];
    expect(planSubteams({ current, seasonSubteamIds: season, primary: "drive", secondary: [] })).toEqual({
      ok: false,
      message: "You can't leave a subteam you lead. Ask a planner to change lead roles.",
    });
    expect(planSubteams({ current, seasonSubteamIds: season, primary: "drive", secondary: ["fab"] }).ok).toBe(true);
  });
});

describe("pictures", () => {
  it("accepts PNG, JPEG and WebP by their bytes, never SVG", () => {
    expect(validatePhoto(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]))).toEqual({ ok: true, contentType: "image/jpeg" });
    expect(validatePhoto(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toEqual({ ok: true, contentType: "image/png" });
    expect(validatePhoto(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toEqual({ ok: false, message: "Use a PNG, JPEG or WebP picture." });
    expect(validatePhoto(new Uint8Array())).toEqual({ ok: false, message: "Choose a picture." });
    expect(validatePhoto(new Uint8Array(1024 * 1024 + 1).fill(0xff)).ok).toBe(false);
  });
});

describe("asking for a role", () => {
  it("takes a kind and a lead role that fits it", () => {
    expect(planRoleRequest({ kind: "MENTOR", leadRole: "LEAD_MENTOR" })).toEqual({ ok: true, kind: "MENTOR", leadRole: "LEAD_MENTOR" });
    expect(planRoleRequest({ kind: "MEMBER", leadRole: "" })).toEqual({ ok: true, kind: "MEMBER", leadRole: "NONE" });
    expect(planRoleRequest({ kind: "MEMBER", leadRole: "ASSISTANT_LEAD" }).ok).toBe(true);
  });

  it("refuses roles nobody can pick, and lead roles that do not fit the kind", () => {
    expect(planRoleRequest({ kind: "ADMIN", leadRole: "NONE" }).ok).toBe(false);
    expect(planRoleRequest({ kind: "MEMBER", leadRole: "PLANNER" }).ok).toBe(false);
    expect(planRoleRequest({ kind: "MENTOR", leadRole: "LEAD" })).toEqual({ ok: false, message: "Mentors lead a subteam as lead mentor." });
    expect(planRoleRequest({ kind: "MEMBER", leadRole: "LEAD_MENTOR" })).toEqual({ ok: false, message: "A lead mentor is a mentor." });
    expect(planRoleRequest({ kind: "VOLUNTEER", leadRole: "LEAD" })).toEqual({ ok: false, message: "Volunteers hold no lead role." });
  });

  it("asks only for what differs from what the person has", () => {
    expect(roleChanges({ kind: "MEMBER", leadRole: "NONE" }, { kind: "MEMBER", leadRole: "NONE" })).toEqual({ requestedKind: null, requestedRole: null });
    expect(roleChanges({ kind: "MEMBER", leadRole: "NONE" }, { kind: "MENTOR", leadRole: "LEAD_MENTOR" })).toEqual({ requestedKind: "MENTOR", requestedRole: "LEAD_MENTOR" });
    expect(roleChanges({ kind: "MEMBER", leadRole: "LEAD" }, { kind: "MEMBER", leadRole: "NONE" })).toEqual({ requestedKind: null, requestedRole: "NONE" });
  });
});

describe("an admin editing someone's subteams", () => {
  const season = ["fab", "drive", "soft"];
  it("keeps, removes and adds subteams with one primary and fitting lead roles", () => {
    const r = planAdminSubteams({
      kind: "MEMBER",
      seasonSubteamIds: season,
      rows: [
        { subteamId: "fab", remove: false, role: "LEAD" },
        { subteamId: "drive", remove: true, role: "NONE" },
      ],
      primary: "fab",
      add: "soft",
    });
    expect(r).toEqual({
      ok: true,
      memberships: [
        { subteamId: "fab", isPrimary: true, role: "LEAD" },
        { subteamId: "soft", isPrimary: false, role: "NONE" },
      ],
    });
  });

  it("makes the first kept subteam primary when the primary was removed", () => {
    const r = planAdminSubteams({ kind: "MENTOR", seasonSubteamIds: season, rows: [{ subteamId: "fab", remove: true, role: "NONE" }], primary: "fab", add: "drive" });
    expect(r).toEqual({ ok: true, memberships: [{ subteamId: "drive", isPrimary: true, role: "NONE" }] });
  });

  it("refuses lead roles that do not fit, subteams outside the season, and subteams for volunteers", () => {
    expect(planAdminSubteams({ kind: "MENTOR", seasonSubteamIds: season, rows: [{ subteamId: "fab", remove: false, role: "LEAD" }], primary: "fab", add: "" }).ok).toBe(false);
    expect(planAdminSubteams({ kind: "MEMBER", seasonSubteamIds: season, rows: [], primary: "", add: "old" }).ok).toBe(false);
    expect(planAdminSubteams({ kind: "VOLUNTEER", seasonSubteamIds: season, rows: [{ subteamId: "fab", remove: false, role: "NONE" }], primary: "fab", add: "" }).ok).toBe(false);
    expect(planAdminSubteams({ kind: "VOLUNTEER", seasonSubteamIds: season, rows: [{ subteamId: "fab", remove: true, role: "NONE" }], primary: "", add: "" })).toEqual({ ok: true, memberships: [] });
  });
});
