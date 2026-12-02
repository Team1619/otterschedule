import { describe, expect, it } from "vitest";
import { checkDatabaseUrl, databaseUrl } from "./database-url";

// A password `openssl rand -base64 32` could make, with / + and =.
const PASSWORD = "62/aB+cD9eF/gH0iJ+kL1mN2oP3qR4sT5uV6wX7yZ8=";

describe("databaseUrl", () => {
  it("uses DATABASE_URL when it is set", () => {
    const url = "postgresql://otterschedule:otterschedule-dev@localhost:5433/otterschedule";
    expect(databaseUrl({ DATABASE_URL: url, POSTGRES_PASSWORD: "ignored" })).toBe(url);
  });

  it("builds the URL from POSTGRES_PASSWORD, encoding / + and =", () => {
    const url = databaseUrl({ POSTGRES_PASSWORD: PASSWORD, POSTGRES_HOST: "db" })!;
    expect(url).toBe(`postgresql://otterschedule:${encodeURIComponent(PASSWORD)}@db:5432/otterschedule`);
    const parsed = new URL(url);
    expect(parsed.hostname).toBe("db");
    expect(parsed.port).toBe("5432");
    expect(decodeURIComponent(parsed.password)).toBe(PASSWORD);
  });

  it("takes the user, host, port and database from the environment", () => {
    expect(databaseUrl({ POSTGRES_PASSWORD: "p", POSTGRES_USER: "u", POSTGRES_HOST: "pg", POSTGRES_PORT: "6543", POSTGRES_DB: "d" })).toBe(
      "postgresql://u:p@pg:6543/d",
    );
  });

  it("is undefined with neither set", () => {
    expect(databaseUrl({})).toBeUndefined();
    expect(databaseUrl({ DATABASE_URL: " ", POSTGRES_PASSWORD: "" })).toBeUndefined();
  });

  it("refuses a URL with an unencoded / in the password, naming the fix", () => {
    const broken = `postgresql://otterschedule:${PASSWORD}@db:5432/otterschedule`;
    expect(() => databaseUrl({ DATABASE_URL: broken })).toThrow(/POSTGRES_PASSWORD.*openssl rand -hex 32/);
    for (const c of ["?", "#"]) expect(() => checkDatabaseUrl(`postgresql://u:a${c}b@db:5432/x`)).toThrow();
  });

  it("accepts ordinary URLs, including + and = in the password and no password", () => {
    for (const url of ["postgresql://u:a+b=@db:5432/x", "postgresql://u@localhost/x", "postgresql://localhost/x?sslmode=require", "postgres://u:p%2Fq@h/x"]) {
      expect(() => checkDatabaseUrl(url)).not.toThrow();
    }
  });
});
