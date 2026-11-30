import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

async function loadAuth(env: Record<string, string>) {
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", "postgresql://unused:unused@127.0.0.1:1/unused");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  vi.stubEnv("BETTER_AUTH_SECRET", "unit-test-secret-0123456789abcdef0123456789");
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return (await import("./auth")).auth;
}

const post = (path: string, body: unknown) =>
  new Request(`http://localhost:3000/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify(body),
  });

afterEach(() => vi.unstubAllEnvs());

describe("auth configuration", () => {
  it("has no dev-login endpoint in production, even with DEV_LOGIN=true", async () => {
    const auth = await loadAuth({ NODE_ENV: "production", DEV_LOGIN: "true" });
    expect("devLogin" in auth.api).toBe(false);
    const res = await auth.handler(post("/dev-login", { personId: "anyone" }));
    expect(res.status).toBe(404);
  });

  it("has no dev-login endpoint when DEV_LOGIN is unset", async () => {
    const auth = await loadAuth({ NODE_ENV: "development", DEV_LOGIN: "" });
    expect("devLogin" in auth.api).toBe(false);
  });

  it("registers the dev-login endpoint only in development with DEV_LOGIN=true", async () => {
    const auth = await loadAuth({ NODE_ENV: "development", DEV_LOGIN: "true" });
    expect("devLogin" in auth.api).toBe(true);
  });

  it("does not allow passwords: email sign-up and sign-in are disabled", async () => {
    const auth = await loadAuth({ NODE_ENV: "production" });
    const body = { email: "someone@team1619.test", password: "password1234", name: "Someone" };
    expect((await auth.handler(post("/sign-up/email", body))).status).toBe(400);
    expect((await auth.handler(post("/sign-in/email", body))).status).toBe(400);
  });

  it("asks Google for accounts on the team's domain, with Google from the environment", async () => {
    const auth = await loadAuth({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret", ROSTER_EMAIL_DOMAIN: "team1619.test" });
    const google = (auth.options.socialProviders as { google?: { hd?: string; clientId?: string } }).google;
    expect(google).toMatchObject({ hd: "team1619.test", clientId: "id" });
  });

  it("with several team domains, lets Google's account chooser offer any Workspace account", async () => {
    const auth = await loadAuth({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret", ROSTER_EMAIL_DOMAIN: "team1619.test, upacreek.test" });
    expect((auth.options.socialProviders as { google?: { hd?: string } }).google?.hd).toBe("*");
  });

  it("has no Google sign-in without both environment values, and none of the generic providers", async () => {
    const auth = await loadAuth({ GOOGLE_CLIENT_ID: "id", ROSTER_EMAIL_DOMAIN: "team1619.test" });
    expect(auth.options.socialProviders).toEqual({});
  });

  it("refuses to start without a roster email domain", async () => {
    await expect(loadAuth({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret", ROSTER_EMAIL_DOMAIN: "" })).rejects.toThrow(/ROSTER_EMAIL_DOMAIN/);
  });

  it("compares emails case-insensitively", async () => {
    vi.resetModules();
    const { normalizeEmail } = await import("./auth");
    expect(normalizeEmail("  Avery.Testwell@Team1619.TEST ")).toBe("avery.testwell@team1619.test");
  });
});
