import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { MAX_PHOTO_BYTES, validatePhoto } from "./profile";

/**
 * Copies the picture a sign-in provider gave (Google's, or an OpenID Connect `picture`) into
 * the person's record, then forgets the provider's URL: pictures are served from here, never
 * hot-linked. Only when the person has no picture and has not removed one before. Never
 * blocks or fails a sign-in.
 */
export async function importProviderPhoto(userId: string): Promise<void> {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { image: true } });
    const url = user?.image;
    if (!url) return;
    await prisma.user.update({ where: { id: userId }, data: { image: null } });
    const person = await prisma.person.findUnique({ where: { userId }, select: { id: true, photoOptOut: true, photo: { select: { personId: true } } } });
    if (!person || person.photoOptOut || person.photo) return;

    const u = new URL(url);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && process.env.NODE_ENV !== "production")) return;
    const res = await fetch(u, { signal: AbortSignal.timeout(4000), redirect: "follow" });
    const length = Number(res.headers.get("content-length") ?? 0);
    if (!res.ok || length > MAX_PHOTO_BYTES) return;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const r = validatePhoto(bytes);
    if (!r.ok) return;
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
    await prisma.personPhoto.create({ data: { personId: person.id, contentType: r.contentType, data: bytes, hash, source: "PROVIDER" } }).catch(() => null);
  } catch (e) {
    console.warn("Picture import skipped:", e instanceof Error ? e.message : e);
  }
}
