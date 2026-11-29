/**
 * Checks an uploaded team logo or icon. Pure. The type comes from the file's bytes, never
 * its name or what the browser claims: PNG, WebP or SVG. An SVG must be a plain drawing: no
 * scripts, event handlers, embedded HTML or links to anything outside the file. The image
 * route also serves SVGs with a Content-Security-Policy that blocks scripts, so this is a
 * second wall, and it gives the admin a clear reason instead of a broken image.
 */
export const MAX_ASSET_BYTES = 1024 * 1024;

export type AssetType = "image/png" | "image/webp" | "image/svg+xml";

export function detectImageType(bytes: Uint8Array): AssetType | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return "image/png";
  }
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  const head = new TextDecoder("utf-8", { fatal: false }).decode(b.subarray(0, 1024)).replace(/^﻿/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return "image/svg+xml";
  return null;
}

const SVG_REFUSED: [RegExp, string][] = [
  [/<script/i, "scripts"],
  [/\son[a-z]+\s*=/i, "event handlers (onload and the like)"],
  [/<foreignObject/i, "embedded HTML"],
  [/<!ENTITY/i, "XML entities"],
  [/javascript:/i, "javascript: links"],
  // href / xlink:href to anything but an anchor inside the file or an inline data image.
  [/(?:xlink:)?href\s*=\s*["']\s*(?!#|data:image\/(?:png|webp|jpeg);)/i, "links to other files"],
  [/url\(\s*["']?\s*(?!#|data:image\/(?:png|webp|jpeg);)/i, "links to other files"],
  [/@import/i, "links to other files"],
];

export function checkSvg(text: string): string[] {
  return [...new Set(SVG_REFUSED.filter(([re]) => re.test(text)).map(([, what]) => what))];
}

export function validateAsset(bytes: Uint8Array): { ok: true; contentType: AssetType } | { ok: false; message: string } {
  if (bytes.length === 0) return { ok: false, message: "Choose an image file." };
  if (bytes.length > MAX_ASSET_BYTES) return { ok: false, message: "The image is larger than 1 MB. Export it smaller and try again." };
  const contentType = detectImageType(bytes);
  if (!contentType) return { ok: false, message: "Use a PNG, WebP or SVG image." };
  if (contentType === "image/svg+xml") {
    const refused = checkSvg(new TextDecoder().decode(bytes));
    if (refused.length) return { ok: false, message: `This SVG has ${refused.join(", ")}. Save it as a plain drawing, or use PNG.` };
  }
  return { ok: true, contentType };
}
