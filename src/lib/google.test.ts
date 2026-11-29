import { describe, expect, it } from "vitest";
import { googleConfig } from "./google";

const env = { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret", ROSTER_EMAIL_DOMAIN: "team1619.org" };

describe("Google sign-in config", () => {
  it("is off without both the client id and secret", () => {
    expect(googleConfig({})).toBeNull();
    expect(googleConfig({ GOOGLE_CLIENT_ID: "x" })).toBeNull();
    expect(googleConfig({ GOOGLE_CLIENT_ID: " ", GOOGLE_CLIENT_SECRET: "y" })).toBeNull();
  });

  it("asks Google for the team domain only, adding no extra scopes", () => {
    const g = googleConfig(env)!;
    expect(g.hd).toBe("team1619.org");
    expect("scope" in g).toBe(false); // defaults: openid, email, profile
  });

  it("keeps name and email, lower-cases the email, and drops the profile picture", () => {
    const g = googleConfig(env)!;
    expect(g.mapProfileToUser({ name: "A B", email: "A.B@Team1619.org", email_verified: true, hd: "team1619.org" })).toEqual({
      name: "A B",
      email: "a.b@team1619.org",
      emailVerified: true,
      image: undefined,
    });
    expect(g.mapProfileToUser({ email: "x@team1619.org", hd: "team1619.org" }).emailVerified).toBe(false);
  });

  it("treats an account outside the team's Workspace domain as unverified, so the gate refuses it", () => {
    const g = googleConfig(env)!;
    expect(g.mapProfileToUser({ email: "x@team1619.org", email_verified: true }).emailVerified).toBe(false);
    expect(g.mapProfileToUser({ email: "x@team1619.org", email_verified: true, hd: "evil.example" }).emailVerified).toBe(false);
  });

  it("refuses to start Google sign-in without a roster email domain", () => {
    expect(() => googleConfig({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" })).toThrow(/ROSTER_EMAIL_DOMAIN/);
  });
});
