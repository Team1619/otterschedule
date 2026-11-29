/**
 * Encrypts sign-in provider client secrets before they are stored. AES-256-GCM with a key
 * derived (HKDF-SHA256) from BETTER_AUTH_SECRET, so there is no extra secret to manage.
 * Changing BETTER_AUTH_SECRET (which also signs everyone out) means entering the providers'
 * client secrets again. Format: "v1.<iv>.<tag>.<ciphertext>", base64url.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

function key(secret: string): Buffer {
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set, so sign-in secrets cannot be encrypted.");
  return Buffer.from(hkdfSync("sha256", secret, "otterschedule", "sign-in provider secrets v1", 32));
}

export function seal(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), body].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** The secret, or null if it cannot be read (a changed BETTER_AUTH_SECRET, or a damaged value). */
export function open(sealed: string, secret: string): string | null {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || body === undefined) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(secret), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
