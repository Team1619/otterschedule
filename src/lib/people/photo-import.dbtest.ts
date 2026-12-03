/**
 * Copying the sign-in provider's picture, against a real database: what is retried at the
 * next sign-in, what is given up for good, and that each skip is logged with its reason and
 * never with the address. The provider is a stubbed fetch. Fake data only.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db";
import { importProviderPhoto } from "./photo-import";

const EMAIL = "photo.import@team1619.test";
const URL_1 = "https://lh3.example.test/a/fake-picture=s96-c";
const URL_2 = "https://lh3.example.test/a/newer-picture=s96-c";
// A 1×1 PNG.
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

let userId: string;
let personId: string;
let logs: string[];
const fetchMock = vi.fn<typeof fetch>();

const png = () => new Response(PNG, { status: 200, headers: { "content-type": "image/png", "content-length": String(PNG.length) } });
const image = async () => (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).image;
const photos = () => prisma.personPhoto.count({ where: { personId } });

async function cleanup() {
  await prisma.person.deleteMany({ where: { email: EMAIL } });
  await prisma.user.deleteMany({ where: { email: EMAIL } });
}

beforeEach(async () => {
  await cleanup();
  userId = (await prisma.user.create({ data: { id: `photo-import-${Date.now()}`, email: EMAIL, name: "Pic Fakename", emailVerified: true, image: URL_1 } })).id;
  personId = (await prisma.person.create({ data: { email: EMAIL, displayName: "Pic Fakename", rosterName: "Pic Fakename", kind: "MEMBER", userId } })).id;
  logs = [];
  for (const level of ["info", "warn"] as const) vi.spyOn(console, level).mockImplementation((...a: unknown[]) => void logs.push(`${level}: ${a.join(" ")}`));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("importing the sign-in provider's picture", () => {
  it("copies the picture in and forgets the address", async () => {
    fetchMock.mockResolvedValueOnce(png());
    expect(await importProviderPhoto(userId)).toEqual({ imported: true });
    expect(await photos()).toBe(1);
    expect(await prisma.personPhoto.findUniqueOrThrow({ where: { personId } })).toMatchObject({ contentType: "image/webp", source: "PROVIDER" }); // re-encoded like an upload
    expect(await image()).toBeNull();
    expect(logs).toEqual(["info: Picture import: copied the sign-in provider's picture."]);
  });

  it("keeps the address after a failed fetch, and the next sign-in copies the picture in", async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("timed out"), { name: "TimeoutError" }));
    expect(await importProviderPhoto(userId)).toMatchObject({ imported: false, reason: "unreachable", retry: true });
    expect(await image()).toBe(URL_1);
    expect(await photos()).toBe(0);
    expect(logs).toEqual(["warn: Picture import skipped: unreachable (TimeoutError); will try again at the next sign-in."]);

    fetchMock.mockResolvedValueOnce(png());
    expect(await importProviderPhoto(userId)).toEqual({ imported: true });
    expect(await photos()).toBe(1);
    expect(await image()).toBeNull();
  });

  it("retries a server error, but gives up on a response that won't change", async () => {
    fetchMock.mockResolvedValueOnce(new Response("busy", { status: 503 }));
    expect(await importProviderPhoto(userId)).toMatchObject({ reason: "http-error", retry: true, detail: "503" });
    expect(await image()).toBe(URL_1);

    fetchMock.mockResolvedValueOnce(new Response("gone", { status: 404 }));
    expect(await importProviderPhoto(userId)).toMatchObject({ reason: "http-error", retry: false, detail: "404" });
    expect(await image()).toBeNull();
    expect(logs.at(-1)).toBe("warn: Picture import skipped: http-error (404).");
  });

  it("logs why a picture that doesn't validate was skipped, without the address", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>not a picture</html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }));
    expect(await importProviderPhoto(userId)).toMatchObject({ reason: "wrong-type", retry: false });
    expect(await image()).toBeNull();
    expect(await photos()).toBe(0);
    expect(logs).toEqual(["warn: Picture import skipped: wrong-type (text/html, 26 bytes)."]);
    expect(logs.join(" ")).not.toContain("lh3.example.test");
    expect(logs.join(" ")).not.toContain("Pic Fakename");
  });

  it("gives up on a picture over the size limit", async () => {
    fetchMock.mockResolvedValueOnce(new Response("x", { status: 200, headers: { "content-type": "image/jpeg", "content-length": String(5_000_000) } }));
    expect(await importProviderPhoto(userId)).toMatchObject({ reason: "too-large", retry: false, detail: "5000000 bytes" });
    expect(await image()).toBeNull();
  });

  it("keeps the address while no person is linked to the account yet", async () => {
    await prisma.person.update({ where: { id: personId }, data: { userId: null } });
    expect(await importProviderPhoto(userId)).toMatchObject({ reason: "not-linked", retry: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await image()).toBe(URL_1);
  });

  it("never fetches for someone who removed a picture or already has one, and forgets the address", async () => {
    await prisma.person.update({ where: { id: personId }, data: { photoOptOut: true } });
    expect(await importProviderPhoto(userId)).toMatchObject({ reason: "opted-out", retry: false });
    expect(await image()).toBeNull();

    await prisma.person.update({ where: { id: personId }, data: { photoOptOut: false } });
    await prisma.personPhoto.create({ data: { personId, contentType: "image/png", data: PNG, hash: "fake", source: "UPLOAD" } });
    await prisma.user.update({ where: { id: userId }, data: { image: URL_1 } });
    expect(await importProviderPhoto(userId)).toMatchObject({ reason: "has-picture", retry: false });
    expect(await image()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logs.every((l) => l.startsWith("info:"))).toBe(true); // everyday cases, not warnings
  });

  it("keeps a newer address that arrived while it was trying the old one", async () => {
    fetchMock.mockImplementationOnce(async () => {
      await prisma.user.update({ where: { id: userId }, data: { image: URL_2 } }); // another sign-in
      return new Response("gone", { status: 404 });
    });
    expect(await importProviderPhoto(userId)).toMatchObject({ reason: "http-error", retry: false });
    expect(await image()).toBe(URL_2);
  });

  it("logs nothing personal when there is no address at all", async () => {
    await prisma.user.update({ where: { id: userId }, data: { image: null } });
    expect(await importProviderPhoto(userId)).toMatchObject({ reason: "no-address", retry: false });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logs).toEqual(["info: Picture import skipped: no-address."]);
  });
});
