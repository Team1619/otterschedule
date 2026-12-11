import { describe, expect, it } from "vitest";
import { parseSlots } from "./slot-params";
import { cleanSubteamPicks, subteamIdsOf } from "./subteams";

describe("a signup's subteams", () => {
  it("lists the first one first, then the others, each once", () => {
    expect(subteamIdsOf({ subteamId: "fab" })).toEqual(["fab"]);
    expect(subteamIdsOf({ subteamId: "fab", extraSubteams: [{ subteamId: "cad" }, { subteamId: "fab" }] })).toEqual(["fab", "cad"]);
  });

  it("reads picks from a form: in order, each once, blanks dropped", () => {
    expect(cleanSubteamPicks(["cad", "", " fab ", "cad", null])).toEqual(["cad", "fab"]);
  });
});

describe("Repeat weekly slots", () => {
  const form = (data: Record<string, string[]>) => (k: string) => data[k] ?? [];

  it("take every subteam picked for a slot", () => {
    expect(parseSlots(form({ "st-t1:2": ["fab", "cad"] }), ["t1:2"])).toEqual([{ templateId: "t1", weekday: 2, subteamIds: ["fab", "cad"] }]);
  });

  it("fall back to the one subteam of someone on one", () => {
    expect(parseSlots(form({ defaultSubteam: ["fab"] }), ["t1:2", "t1:2", "bad"])).toEqual([{ templateId: "t1", weekday: 2, subteamIds: ["fab"] }]);
  });
});
