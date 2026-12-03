import "server-only";
/**
 * Re-encodes uploaded pictures on the server. Profile pictures are always decoded and written
 * again as a small WebP: that drops EXIF data, including GPS location from phone photos,
 * applies the photo's rotation, and keeps what is stored small. Team logos keep their quality:
 * SVG is stored as uploaded, PNG and WebP only scaled down when very large.
 *
 * The type is always checked from the bytes first (photoTypeOf, detectImageType), so sharp is
 * never handed an SVG or anything else it should not open.
 */
import sharp from "sharp";
import { detectImageType, MAX_ASSET_BYTES, validateAsset, type AssetType } from "@/lib/brand/validate";
import { MAX_PHOTO_BYTES, photoTypeOf } from "@/lib/people/profile";

/** What the browser may send: phone photos are often several MB before they are shrunk. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_UPLOAD_TEXT = "10 MB";
/** Profile pictures are shown at 96 px at most; 512 covers high-density screens. */
export const PHOTO_SIZE = 512;
/** Logos and icons wider or taller than this are scaled down; anything smaller is kept as is. */
export const ASSET_MAX_SIDE = 2048;
/** Refuse decompression bombs: a 10 MB file can claim billions of pixels. */
const LIMIT_PIXELS = 50_000_000;

type Result<T> = ({ ok: true; bytes: Uint8Array<ArrayBuffer> } & T) | { ok: false; message: string };

const copy = (b: Buffer): Uint8Array<ArrayBuffer> => new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);

/** A profile picture from an upload or the sign-in provider: PNG, JPEG or WebP in, a 512 px WebP out. */
export async function reencodePhoto(bytes: Uint8Array): Promise<Result<{ contentType: "image/webp" }>> {
  if (bytes.length === 0) return { ok: false, message: "Choose a picture." };
  if (bytes.length > MAX_UPLOAD_BYTES) return { ok: false, message: `The picture is larger than ${MAX_UPLOAD_TEXT}. Use a smaller one.` };
  if (!photoTypeOf(bytes)) return { ok: false, message: "Use a PNG, JPEG or WebP picture." };
  try {
    const out = await sharp(bytes, { limitInputPixels: LIMIT_PIXELS, failOn: "error" })
      .rotate() // upright, from the EXIF orientation, before the EXIF is dropped
      .resize(PHOTO_SIZE, PHOTO_SIZE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer(); // no withMetadata(): EXIF, GPS and the rest are not written
    if (out.length > MAX_PHOTO_BYTES) return { ok: false, message: "That picture could not be made small enough. Try another one." };
    return { ok: true, bytes: copy(out), contentType: "image/webp" };
  } catch {
    return { ok: false, message: "That picture could not be read. Try saving it as a JPEG or PNG." };
  }
}

/**
 * A team logo or icon: checked as before (type from the bytes, SVG a plain drawing). SVG is
 * kept exactly; PNG and WebP are kept as uploaded unless larger than ASSET_MAX_SIDE or the
 * stored limit, and then scaled down in their own format.
 */
export async function prepareAsset(bytes: Uint8Array): Promise<Result<{ contentType: AssetType }>> {
  if (bytes.length === 0) return { ok: false, message: "Choose an image file." };
  if (bytes.length > MAX_UPLOAD_BYTES) return { ok: false, message: `The image is larger than ${MAX_UPLOAD_TEXT}. Export it smaller and try again.` };
  const type = detectImageType(bytes);
  if (type === "image/svg+xml" || !type) {
    const r = validateAsset(bytes);
    return r.ok ? { ok: true, bytes: new Uint8Array(bytes), contentType: r.contentType } : r;
  }
  try {
    const img = sharp(bytes, { limitInputPixels: LIMIT_PIXELS, failOn: "error" });
    const meta = await img.metadata();
    const large = Math.max(meta.width ?? 0, meta.height ?? 0) > ASSET_MAX_SIDE;
    if (!large && bytes.length <= MAX_ASSET_BYTES) return { ok: true, bytes: new Uint8Array(bytes), contentType: type };
    const resized = img.resize(ASSET_MAX_SIDE, ASSET_MAX_SIDE, { fit: "inside", withoutEnlargement: true });
    const out = await (type === "image/png" ? resized.png({ compressionLevel: 9 }) : resized.webp({ quality: 90 })).toBuffer();
    if (out.length > MAX_ASSET_BYTES) return { ok: false, message: "The image is still larger than 1 MB after scaling it down. Export it smaller and try again." };
    return { ok: true, bytes: copy(out), contentType: type };
  } catch {
    return { ok: false, message: "That image could not be read. Export it again as PNG and try again." };
  }
}
