import { describe, expect, it } from "vitest";
import { open, seal } from "./secret-box";

const SECRET = "a-test-secret-that-is-long-enough";

describe("sealing sign-in secrets", () => {
  it("round-trips, and never stores the plain text", () => {
    const sealed = seal("client-secret-123", SECRET);
    expect(sealed).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(sealed).not.toContain("client-secret-123");
    expect(open(sealed, SECRET)).toBe("client-secret-123");
  });

  it("uses a fresh nonce each time", () => {
    expect(seal("x", SECRET)).not.toBe(seal("x", SECRET));
  });

  it("cannot be read with another server secret, or once tampered with", () => {
    const sealed = seal("client-secret-123", SECRET);
    expect(open(sealed, "a-different-secret-entirely")).toBeNull();
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(open(parts.join("."), SECRET)).toBeNull();
    expect(open("garbage", SECRET)).toBeNull();
  });

  it("refuses a missing server secret", () => {
    expect(() => seal("x", "")).toThrow(/BETTER_AUTH_SECRET/);
  });
});
