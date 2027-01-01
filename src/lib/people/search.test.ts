import { describe, expect, it } from "vitest";
import { findPeople } from "./search";

const people = [
  { name: "Kai Lorem", subteams: ["Fabrication"] },
  { name: "Zoë Testwell-Fixturo", subteams: ["Robot Software", "Strategy"] },
  { name: "Fabian Mockford", subteams: [] },
];
const found = (q: string) => findPeople(people, q).map((p) => p.name.split(" ")[0]);

describe("finding people", () => {
  it("matches the start of any word of the name or a subteam, in any order", () => {
    expect(found("kai")).toEqual(["Kai"]);
    expect(found("lo KA")).toEqual(["Kai"]);
    expect(found("fab")).toEqual(["Kai", "Fabian"]);
    expect(found("zoe fix")).toEqual(["Zoë"]);
    expect(found("soft")).toEqual(["Zoë"]);
    expect(found("orem")).toEqual([]);
  });

  it("finds nobody until something is typed", () => {
    expect(found("  ")).toEqual([]);
  });
});
