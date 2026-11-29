import { describe, expect, it } from "vitest";
import { defaultSubteam, usualSubteams } from "./default-subteam";

const TUE = 2;
const SAT = 6;

describe("the subteam the Sign up picker starts on", () => {
  it("is the subteam used for the same weekly shift in other weeks", () => {
    const usual = usualSubteams(
      [
        { templateId: "evening", weekday: TUE, subteamId: "drive" },
        { templateId: "evening", weekday: TUE, subteamId: "drive" },
        { templateId: "morning", weekday: SAT, subteamId: "fab" },
      ],
      ["fab", "drive"],
    );
    expect(defaultSubteam({ templateId: "evening", weekday: TUE }, usual, "fab")).toBe("drive");
    expect(defaultSubteam({ templateId: "morning", weekday: SAT }, usual, "fab")).toBe("fab");
  });

  it("falls back to the primary subteam for a new slot, another weekday, or a one-off shift", () => {
    const usual = usualSubteams([{ templateId: "evening", weekday: TUE, subteamId: "drive" }], ["fab", "drive"]);
    expect(defaultSubteam({ templateId: "evening", weekday: 4 }, usual, "fab")).toBe("fab");
    expect(defaultSubteam({ templateId: "afternoon", weekday: TUE }, usual, "fab")).toBe("fab");
    expect(defaultSubteam({ templateId: null, weekday: TUE }, usual, "fab")).toBe("fab");
  });

  it("takes the most used subteam, then the most recent on a tie, and ignores subteams the person left", () => {
    const usual = usualSubteams(
      [
        { templateId: "evening", weekday: TUE, subteamId: "fab" },
        { templateId: "evening", weekday: TUE, subteamId: "drive" },
        { templateId: "evening", weekday: TUE, subteamId: "old" },
        { templateId: "evening", weekday: TUE, subteamId: "old" },
      ],
      ["fab", "drive"],
    );
    expect(defaultSubteam({ templateId: "evening", weekday: TUE }, usual, "fab")).toBe("drive");
  });
});
