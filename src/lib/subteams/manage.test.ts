import { describe, expect, it } from "vitest";
import { cleanSubteamName } from "./manage";

describe("subteam names", () => {
  it("cleans a name, and refuses blank or long ones", () => {
    expect(cleanSubteamName("  Pit   Crew ")).toEqual({ ok: true, name: "Pit Crew" });
    expect(cleanSubteamName(" ")).toEqual({ ok: false, message: "Name: required." });
    expect(cleanSubteamName("x".repeat(61))).toEqual({ ok: false, message: "Name: 60 characters at most." });
  });
});
