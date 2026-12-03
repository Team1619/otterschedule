import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { reencodePhoto } from "@/lib/images/reencode";
import { MAX_PHOTO_BYTES } from "./profile";

export type ImportSkip =
  | "no-address" // the provider sent no picture
  | "not-linked" // no Person linked to the account yet
  | "opted-out" // the person removed a picture before
  | "has-picture"
  | "bad-address" // not https (http only outside production)
  | "unreachable" // network error or timeout
  | "http-error"
  | "too-large"
  | "wrong-type";

export type ImportResult = { imported: true } | { imported: false; reason: ImportSkip; retry: boolean; detail?: string };

/** HTTP statuses worth another try at the next sign-in. */
const TRANSIENT = (status: number) => status === 408 || status === 429 || status >= 500;

/**
 * Copies the picture a sign-in provider gave (Google's, or an OpenID Connect `picture`) into
 * the person's record: pictures are served from here, never hot-linked. Only when the person
 * has no picture and has not removed one before. Never blocks or fails a sign-in.
 *
 * The provider's address is kept until the import succeeds or fails for a reason that won't
 * change; a failure that might pass (the account not linked yet, a timeout, a 5xx) keeps it,
 * and the next sign-in tries again. Each outcome is logged with its reason, never with the
 * address or anything that names the person.
 */
export async function importProviderPhoto(userId: string): Promise<ImportResult> {
  let result: ImportResult;
  let url: string | null | undefined;
  try {
    url = (await prisma.user.findUnique({ where: { id: userId }, select: { image: true } }))?.image;
    result = url ? await tryImport(userId, url) : { imported: false, reason: "no-address", retry: false };
  } catch (e) {
    result = { imported: false, reason: "unreachable", retry: true, detail: e instanceof Error ? e.name : "error" };
  }
  // Forget the address once it is done with: on success, or a failure that won't change.
  // Only if it is still the same address, so a newer one from another sign-in is kept.
  if (url && (result.imported || !result.retry)) {
    await prisma.user.updateMany({ where: { id: userId, image: url }, data: { image: null } }).catch(() => null);
  }
  log(result);
  return result;
}

async function tryImport(userId: string, url: string): Promise<ImportResult> {
  const skip = (reason: ImportSkip, retry = false, detail?: string): ImportResult => ({ imported: false, reason, retry, detail });

  const person = await prisma.person.findUnique({ where: { userId }, select: { id: true, photoOptOut: true, photo: { select: { personId: true } } } });
  if (!person) return skip("not-linked", true);
  if (person.photoOptOut) return skip("opted-out");
  if (person.photo) return skip("has-picture");

  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return skip("bad-address");
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && process.env.NODE_ENV !== "production")) return skip("bad-address", false, u.protocol);

  let res: Response;
  try {
    res = await fetch(u, { signal: AbortSignal.timeout(4000), redirect: "follow" });
  } catch (e) {
    return skip("unreachable", true, e instanceof Error ? e.name : "error");
  }
  if (!res.ok) return skip("http-error", TRANSIENT(res.status), String(res.status));
  const type = res.headers.get("content-type")?.split(";")[0].trim() || "no content type";
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_PHOTO_BYTES) return skip("too-large", false, `${length} bytes`);
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await res.arrayBuffer());
  } catch (e) {
    return skip("unreachable", true, e instanceof Error ? e.name : "error");
  }
  if (bytes.length > MAX_PHOTO_BYTES) return skip("too-large", false, `${bytes.length} bytes`);
  // Re-encoded like an upload: small, upright, and without the file's metadata.
  const r = await reencodePhoto(bytes);
  if (!r.ok) return skip("wrong-type", false, `${type}, ${bytes.length} bytes`);

  const hash = createHash("sha256").update(r.bytes).digest("hex").slice(0, 16);
  // A picture saved meanwhile (another sign-in, or an upload) wins.
  const saved = await prisma.personPhoto
    .create({ data: { personId: person.id, contentType: r.contentType, data: r.bytes, hash, source: "PROVIDER" } })
    .then(() => true)
    .catch(() => false);
  return saved ? { imported: true } : skip("has-picture");
}

function log(r: ImportResult) {
  if (r.imported) return console.info("Picture import: copied the sign-in provider's picture.");
  // No address and an existing picture are the everyday cases: not worth a warning.
  const quiet = r.reason === "no-address" || r.reason === "has-picture" || r.reason === "opted-out";
  const line = `Picture import skipped: ${r.reason}${r.detail ? ` (${r.detail})` : ""}${r.retry ? "; will try again at the next sign-in" : ""}.`;
  if (quiet) console.info(line);
  else console.warn(line);
}
