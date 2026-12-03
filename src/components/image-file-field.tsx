"use client";

import { useState, type ComponentProps } from "react";
import { TextField } from "@/components/m3";

/** Longest side, in px, a picture is shrunk to in the browser before upload. */
const SIDES = { photo: 512, logo: 2048 } as const;
/** A logo smaller than this, and within the side limit, is sent exactly as chosen. */
const LOGO_KEEP_BYTES = 1024 * 1024;

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Shrinks a picture in the browser: phones send far less, and the upload stays well under the
 * server's limit. Returns null when there is nothing to do or the browser cannot decode it
 * (the server then checks the original and says what is wrong).
 */
async function shrink(file: File, kind: "photo" | "logo"): Promise<File | null> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) return null; // SVG and the rest go as they are
  if (kind === "logo" && file.type === "image/heic") return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  const max = SIDES[kind];
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  if (kind === "logo" && scale === 1 && file.size <= LOGO_KEEP_BYTES) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // Logos keep their format (PNG stays lossless); photos become WebP, or JPEG where a browser
  // cannot write WebP.
  const wanted = kind === "logo" ? file.type : "image/webp";
  let blob = await toBlob(canvas, wanted, 0.85);
  if (!blob || blob.type !== wanted) blob = kind === "photo" ? await toBlob(canvas, "image/jpeg", 0.85) : null;
  if (!blob || blob.size >= file.size) return null;
  const ext = blob.type.split("/")[1].replace("jpeg", "jpg");
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.${ext}`, { type: blob.type });
}

/**
 * A file field for a picture or logo that shrinks the chosen file before upload. The server
 * re-encodes what arrives anyway; this only spares the upload. Never blocks: when it can't
 * shrink a file, the original goes up.
 */
export function ImageFileField({ kind, onChange, ...props }: { kind: "photo" | "logo" } & Omit<ComponentProps<typeof TextField>, "type">) {
  const [busy, setBusy] = useState(false);
  return (
    <TextField
      {...props}
      type="file"
      data-shrinking={busy ? "true" : undefined}
      onChange={async (e) => {
        const input = e.currentTarget;
        onChange?.(e);
        const file = input.files?.[0];
        if (!file) return;
        setBusy(true);
        try {
          const small = await shrink(file, kind).catch(() => null);
          if (small && input.files?.[0] === file) {
            const dt = new DataTransfer();
            dt.items.add(small);
            input.files = dt.files;
          }
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
