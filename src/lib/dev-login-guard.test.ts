import { describe, expect, it } from "vitest";
import { assertDevLoginSafe, isDevLoginEnabled } from "./dev-login-guard";

describe("dev login guard", () => {
  it("is enabled only with DEV_LOGIN=true outside production", () => {
    expect(isDevLoginEnabled({ DEV_LOGIN: "true", NODE_ENV: "development" })).toBe(true);
    expect(isDevLoginEnabled({ DEV_LOGIN: "true", NODE_ENV: "test" })).toBe(true);
    expect(isDevLoginEnabled({ DEV_LOGIN: "true", NODE_ENV: "production" })).toBe(false);
    expect(isDevLoginEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(isDevLoginEnabled({ DEV_LOGIN: "1", NODE_ENV: "development" })).toBe(false);
  });

  it("refuses to start when DEV_LOGIN=true in production", () => {
    expect(() => assertDevLoginSafe({ DEV_LOGIN: "true", NODE_ENV: "production" })).toThrow(/Refusing to start/);
  });

  it("starts normally otherwise", () => {
    expect(() => assertDevLoginSafe({ NODE_ENV: "production" })).not.toThrow();
    expect(() => assertDevLoginSafe({ DEV_LOGIN: "true", NODE_ENV: "development" })).not.toThrow();
  });
});
