import { describe, expect, it } from "vitest";
import { deleteBlockers } from "./delete";

const none = { self: false, adminViaServer: false, signups: 0, signupsForOthers: 0 };

describe("deleteBlockers", () => {
  it("lets someone with no history go", () => {
    expect(deleteBlockers(none)).toEqual([]);
  });

  it("never yourself, nor an admin the server names", () => {
    expect(deleteBlockers({ ...none, self: true })).toEqual(["You can't delete yourself."]);
    expect(deleteBlockers({ ...none, adminViaServer: true })).toEqual(["ADMIN_EMAILS on the server makes them an admin: take them out of it first."]);
  });

  it("keeps anyone with shift history, theirs or signups they made for others", () => {
    expect(deleteBlockers({ ...none, signups: 1 })).toEqual(["They have 1 signup in the schedule's history."]);
    expect(deleteBlockers({ ...none, signups: 3, signupsForOthers: 2 })).toEqual([
      "They have 3 signups in the schedule's history.",
      "They signed people up for 2 shifts.",
    ]);
    expect(deleteBlockers({ ...none, signupsForOthers: 1 })).toEqual(["They signed someone up for 1 shift."]);
  });
});
