import { describe, expect, it } from "vitest";
import { activeProviders, callbackUrl, envGoogle, isVerified, loginButtons, mapProfile, validateProvider, type ProviderInput, type ProviderRow } from "./providers";

const input = (over: Partial<ProviderInput> = {}): ProviderInput => ({
  kind: "OIDC",
  slug: "entra",
  label: "Sign in with Microsoft",
  icon: "corporate_fare",
  style: "outlined",
  clientId: "client-id",
  clientSecret: "client-secret",
  discoveryUrl: "https://login.example.test/v2.0/.well-known/openid-configuration",
  authorizationUrl: "",
  tokenUrl: "",
  userInfoUrl: "",
  scopes: "openid email profile",
  trustEmails: false,
  enabled: true,
  ...over,
});

const row = (over: Partial<ProviderRow> = {}): ProviderRow => ({
  slug: "entra",
  kind: "OIDC",
  label: "Microsoft",
  icon: "corporate_fare",
  style: "outlined",
  position: 1,
  enabled: true,
  clientId: "id",
  clientSecret: "secret",
  discoveryUrl: "https://login.example.test/.well-known/openid-configuration",
  authorizationUrl: null,
  tokenUrl: null,
  userInfoUrl: null,
  scopes: "openid email profile",
  trustEmails: false,
  ...over,
});

describe("validating a sign-in provider", () => {
  it("accepts an OpenID Connect provider by discovery URL, or by its three endpoints", () => {
    expect(validateProvider(input(), { creating: true })).toMatchObject({ ok: true, data: { slug: "entra", kind: "OIDC" } });
    const manual = validateProvider(
      input({ discoveryUrl: "", authorizationUrl: "https://idp.example.test/authorize", tokenUrl: "https://idp.example.test/token", userInfoUrl: "https://idp.example.test/userinfo" }),
      { creating: true },
    );
    expect(manual.ok).toBe(true);
  });

  it("Google always has the id google and the standard scopes", () => {
    const r = validateProvider(input({ kind: "GOOGLE", slug: "whatever", scopes: "" }), { creating: true });
    expect(r).toMatchObject({ ok: true, data: { slug: "google", scopes: "openid email profile", trustEmails: false } });
  });

  it("needs a secret when creating, and keeps the saved one when an edit leaves it blank", () => {
    expect(validateProvider(input({ clientSecret: "" }), { creating: true })).toEqual({ ok: false, errors: ["Client secret: required."] });
    expect(validateProvider(input({ clientSecret: "" }), { creating: false })).toMatchObject({ ok: true, data: { clientSecret: null } });
  });

  it("refuses bad ids, http or missing endpoints, and scopes without openid and email", () => {
    const errors = (over: Partial<ProviderInput>) => (validateProvider(input(over), { creating: true }) as { errors: string[] }).errors;
    expect(errors({ slug: "Bad ID" })[0]).toMatch(/^ID:/);
    expect(errors({ slug: "callback" })).toEqual(['ID: "callback" is reserved. Pick another.']);
    expect(errors({ discoveryUrl: "http://idp.example.test/.well-known/openid-configuration" })).toEqual(["Discovery URL: an https:// address."]);
    expect(errors({ discoveryUrl: "" })[0]).toMatch(/^Give the discovery URL/);
    expect(errors({ scopes: "profile" })).toEqual(['Scopes: include "openid".', 'Scopes: include "email".']);
    expect(errors({ label: "", icon: "rocket", style: "loud" })).toEqual([
      "Button label: 1 to 40 characters.",
      "Button icon: pick one from the list.",
      "Button style: filled, tonal or outlined.",
    ]);
  });

  it("allows http only where asked (development)", () => {
    expect(validateProvider(input({ discoveryUrl: "http://localhost:9000/.well-known/openid-configuration" }), { creating: true, allowHttp: true }).ok).toBe(true);
  });
});

describe("the providers in use and the login page", () => {
  const env = { GOOGLE_CLIENT_ID: "g-id", GOOGLE_CLIENT_SECRET: "g-secret" };

  it("puts Google from the environment first, then enabled saved providers in order", () => {
    const active = activeProviders([row({ slug: "b", position: 2, label: "B" }), row({ slug: "a", position: 1, label: "A" }), row({ slug: "off", enabled: false })], env);
    expect(active.map((p) => p.slug)).toEqual(["google", "a", "b"]);
    expect(loginButtons(active)[0]).toEqual({ slug: "google", label: "Sign in with Google", icon: "login", style: "filled" });
  });

  it("a saved Google provider replaces the environment's, even while it is turned off", () => {
    expect(activeProviders([row({ slug: "google", kind: "GOOGLE", enabled: false })], env)).toEqual([]);
  });

  it("leaves out a provider whose secret cannot be read (a changed BETTER_AUTH_SECRET)", () => {
    expect(activeProviders([row({ clientSecret: null })], {})).toEqual([]);
  });

  it("adds one OpenID Connect provider from the environment, replaced by a saved one with its ID", () => {
    const oidcEnv = { OIDC_ID: "microsoft", OIDC_LABEL: "Sign in with Microsoft", OIDC_CLIENT_ID: "id", OIDC_CLIENT_SECRET: "s", OIDC_DISCOVERY_URL: "https://login.example.test/.well-known/openid-configuration", OIDC_TRUST_EMAILS: "true" };
    expect(activeProviders([], oidcEnv)).toMatchObject([{ slug: "microsoft", kind: "OIDC", label: "Sign in with Microsoft", trustEmails: true }]);
    expect(activeProviders([row({ slug: "microsoft", label: "Saved" })], oidcEnv).map((p) => p.label)).toEqual(["Saved"]);
    expect(activeProviders([], { ...oidcEnv, OIDC_DISCOVERY_URL: "" })).toEqual([]);
  });

  it("knows the environment's Google only when both values are set", () => {
    expect(envGoogle({ GOOGLE_CLIENT_ID: "x" })).toBeNull();
    expect(envGoogle(env)?.clientSecret).toBe("g-secret");
  });

  it("gives the callback address to register with the provider", () => {
    expect(callbackUrl("https://schedule.example.org/", "entra")).toBe("https://schedule.example.org/api/auth/callback/entra");
  });
});

describe("who counts as verified", () => {
  const domain = ["team1619.test"];
  it("always needs an address on the roster domain", () => {
    expect(isVerified({ kind: "OIDC", trustEmails: true }, { email: "a@elsewhere.test", email_verified: true }, domain)).toBe(false);
  });

  it("Google: verified and from the team's Workspace", () => {
    expect(isVerified({ kind: "GOOGLE", trustEmails: false }, { email: "a@team1619.test", email_verified: true, hd: "team1619.test" }, domain)).toBe(true);
    expect(isVerified({ kind: "GOOGLE", trustEmails: false }, { email: "a@team1619.test", email_verified: true }, domain)).toBe(false);
  });

  it("OpenID Connect: the provider's claim, or the admin's trust in its addresses", () => {
    const p = { kind: "OIDC" as const, trustEmails: false };
    expect(isVerified(p, { email: "A@Team1619.test", email_verified: "true" }, domain)).toBe(true);
    expect(isVerified(p, { email: "a@team1619.test" }, domain)).toBe(false);
    expect(isVerified({ ...p, trustEmails: true }, { email: "a@team1619.test" }, domain)).toBe(true);
  });

  it("accepts any of several team domains, and Google accounts from any of their Workspaces", () => {
    const domains = ["team1619.test", "upacreek.test"];
    expect(isVerified({ kind: "OIDC", trustEmails: false }, { email: "a@upacreek.test", email_verified: true }, domains)).toBe(true);
    expect(isVerified({ kind: "OIDC", trustEmails: false }, { email: "a@other.test", email_verified: true }, domains)).toBe(false);
    expect(isVerified({ kind: "GOOGLE", trustEmails: false }, { email: "a@upacreek.test", email_verified: true, hd: "upacreek.test" }, domains)).toBe(true);
    expect(isVerified({ kind: "GOOGLE", trustEmails: false }, { email: "a@upacreek.test", email_verified: true, hd: "other.test" }, domains)).toBe(false);
  });

  it("maps name, email and the picture's address (only an http(s) one)", () => {
    expect(mapProfile({ kind: "OIDC", trustEmails: true }, { email: "A@team1619.test", preferred_username: "a" }, domain)).toEqual({
      name: "a",
      email: "a@team1619.test",
      emailVerified: true,
      image: undefined,
    });
    expect(mapProfile({ kind: "OIDC", trustEmails: true }, { email: "a@team1619.test", picture: "https://idp.example.test/a.jpg" }, domain).image).toBe(
      "https://idp.example.test/a.jpg",
    );
    expect(mapProfile({ kind: "OIDC", trustEmails: true }, { email: "a@team1619.test", picture: "javascript:x" }, domain).image).toBeUndefined();
  });
});
