"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Button, TextField } from "@/components/m3";
import { PhotoEditor, renderCrop } from "@/components/photo-editor";
import { START, type CropState } from "@/lib/images/crop";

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
 * A file field for a picture or logo. A profile picture opens the crop and straighten editor
 * once chosen, and what is uploaded is the framed square it renders; Cancel clears the choice,
 * keeping the current picture. A logo is only shrunk when very large. The server re-encodes
 * whatever arrives, and without JavaScript the plain file upload still works.
 */
export function ImageFileField({ kind, onChange, ...props }: { kind: "photo" | "logo" } & Omit<ComponentProps<typeof TextField>, "type">) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const [editing, setEditing] = useState<{ image: ImageBitmap; name: string; crop: CropState } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // The picture as chosen, kept to edit again.
  const original = useRef<{ image: ImageBitmap; name: string; crop: CropState } | null>(null);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const setFile = (file: File | null) => {
    const el = input.current;
    if (!el) return;
    if (!file) {
      el.value = "";
      return;
    }
    const dt = new DataTransfer();
    dt.items.add(file);
    el.files = dt.files;
  };

  return (
    <div className="space-y-2">
      <TextField
        {...props}
        ref={(el: HTMLInputElement | null) => {
          input.current = el;
        }}
        type="file"
        data-shrinking={busy ? "true" : undefined}
        onChange={async (e) => {
          const el = e.currentTarget;
          onChange?.(e);
          const file = el.files?.[0];
          setPreview(null);
          original.current = null;
          if (!file) return;
          setBusy(true);
          try {
            if (kind === "photo" && /^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) {
              // Upright from the photo's EXIF orientation, as phones store them sideways.
              const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
              if (image) {
                original.current = { image, name: file.name, crop: START };
                setEditing(original.current);
                return;
              }
            }
            const small = await shrink(file, kind).catch(() => null);
            if (small && el.files?.[0] === file) setFile(small);
          } finally {
            setBusy(false);
          }
        }}
      />
      {preview && (
        <div className="flex items-center gap-3" data-testid="photo-preview">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the file about to be uploaded */}
          <img src={preview} alt="The picture as it will be uploaded" className="size-14 rounded-full object-cover" />
          <Button variant="text" icon="edit" onClick={() => setEditing(original.current)} data-testid="photo-edit-again">
            Crop again
          </Button>
        </div>
      )}
      {editing && (
        <PhotoEditor
          image={editing.image}
          initial={editing.crop}
          onCancel={() => {
            setEditing(null);
            // Nothing chosen yet, or editing again: keep what there was.
            if (!preview) {
              setFile(null);
              original.current = null;
            }
          }}
          onSave={async (crop) => {
            const file = await renderCrop(editing.image, crop, editing.name);
            setEditing(null);
            if (!file) return;
            original.current = { ...editing, crop };
            setFile(file);
            setPreview(URL.createObjectURL(file));
          }}
        />
      )}
    </div>
  );
}
