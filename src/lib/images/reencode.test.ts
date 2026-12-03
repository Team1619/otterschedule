import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ASSET_MAX_SIDE, MAX_UPLOAD_BYTES, PHOTO_SIZE, prepareAsset, reencodePhoto } from "./reencode";

const solid = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 30, g: 90, b: 160 } } });
/** Random pixels compress badly: a realistic stand-in for a phone photo's size. */
const noise = (width: number, height: number) => sharp(Buffer.from(Array.from({ length: width * height * 3 }, () => Math.floor(Math.random() * 256))), { raw: { width, height, channels: 3 } });

describe("profile pictures", () => {
  it("drops EXIF data, GPS location included, and keeps the picture upright", async () => {
    // A phone photo stored sideways (orientation 6: rotate 90° to view), with a location.
    const phone = await solid(400, 200)
      .withMetadata({ orientation: 6 })
      .withExif({ IFD0: { Make: "FakePhone", Copyright: "Test" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "45/1 30/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "122/1 40/1 0/1" } })
      .jpeg()
      .toBuffer();
    const before = await sharp(phone).metadata();
    expect(before.exif).toBeDefined();
    expect(before.orientation).toBe(6);

    const r = await reencodePhoto(new Uint8Array(phone));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.contentType).toBe("image/webp");
    const after = await sharp(r.bytes).metadata();
    expect(after.format).toBe("webp");
    expect(after.exif).toBeUndefined();
    expect(after.xmp).toBeUndefined();
    expect(after.orientation).toBeUndefined();
    expect([after.width, after.height]).toEqual([200, 400]); // turned upright
    expect(Buffer.from(r.bytes).includes("FakePhone")).toBe(false);
  });

  it("shrinks a large phone-sized photo to 512 px, well under the stored limit", async () => {
    const big = await noise(1600, 1200).jpeg({ quality: 95 }).toBuffer();
    expect(big.length).toBeGreaterThan(1024 * 1024); // over the old 1 MB limit
    const r = await reencodePhoto(new Uint8Array(big));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const m = await sharp(r.bytes).metadata();
    expect([m.width, m.height]).toEqual([PHOTO_SIZE, 384]);
    expect(r.bytes.length).toBeLessThan(1024 * 1024);
  });

  it("never enlarges a small picture", async () => {
    const r = await reencodePhoto(new Uint8Array(await solid(64, 48).png().toBuffer()));
    expect(r.ok && (await sharp(r.bytes).metadata()).width).toBe(64);
  });

  it("refuses what is not a PNG, JPEG or WebP, broken files, and uploads over 10 MB, with a message", async () => {
    expect(await reencodePhoto(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toEqual({ ok: false, message: "Use a PNG, JPEG or WebP picture." });
    expect(await reencodePhoto(new Uint8Array())).toEqual({ ok: false, message: "Choose a picture." });
    const broken = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]);
    expect(await reencodePhoto(broken)).toEqual({ ok: false, message: expect.stringMatching(/could not be read/) });
    const huge = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    huge.set([0xff, 0xd8, 0xff]);
    expect(await reencodePhoto(huge)).toEqual({ ok: false, message: "The picture is larger than 10 MB. Use a smaller one." });
  });
});

describe("team logos and icons", () => {
  it("keeps an SVG and an ordinary PNG exactly as uploaded", async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>');
    expect(await prepareAsset(svg)).toEqual({ ok: true, bytes: svg, contentType: "image/svg+xml" });
    const png = new Uint8Array(await solid(800, 300).png().toBuffer());
    expect(await prepareAsset(png)).toEqual({ ok: true, bytes: png, contentType: "image/png" });
  });

  it("scales a very large PNG down in its own format", async () => {
    const r = await prepareAsset(new Uint8Array(await solid(4000, 1000).png().toBuffer()));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.contentType).toBe("image/png");
    const m = await sharp(r.bytes).metadata();
    expect([m.format, m.width, m.height]).toEqual(["png", ASSET_MAX_SIDE, 512]);
  });

  it("still refuses an SVG with scripts, and other types", async () => {
    const bad = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(await prepareAsset(bad)).toMatchObject({ ok: false, message: expect.stringMatching(/scripts/) });
    expect(await prepareAsset(new Uint8Array(await solid(10, 10).jpeg().toBuffer()))).toEqual({ ok: false, message: "Use a PNG, WebP or SVG image." });
  });
});
