import { describe, expect, it } from "vitest";
import { adminEmailsFromEnv } from "./admin-config";

describe("ADMIN_EMAILS", () => {
  it("reads a comma- or space-separated list, in any letter case", () => {
    const s = adminEmailsFromEnv({ ADMIN_EMAILS: " Rowan.Server@Example.org, ops@example.org  ,\nthird@example.org" });
    expect([...s]).toEqual(["rowan.server@example.org", "ops@example.org", "third@example.org"]);
  });

  it("is empty when unset or blank, and ignores entries that are not addresses", () => {
    expect(adminEmailsFromEnv({}).size).toBe(0);
    expect(adminEmailsFromEnv({ ADMIN_EMAILS: " , " }).size).toBe(0);
    expect([...adminEmailsFromEnv({ ADMIN_EMAILS: "yes, admin@example.org" })]).toEqual(["admin@example.org"]);
  });
});
