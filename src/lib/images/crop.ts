/**
 * The math behind the profile picture editor: a square frame over a picture that can be
 * zoomed, moved and rotated, never showing empty corners. Pure; all lengths are in frame
 * pixels, with the frame's center at the origin.
 */

export interface CropState {
  /** 1 = the picture just covers the frame; up to MAX_ZOOM. */
  zoom: number;
  /** Fine rotation in degrees, −45 to 45. */
  angle: number;
  /** Quarter turns clockwise, 0 to 3. */
  quarter: number;
  /** Where the picture's center sits, relative to the frame's center. */
  x: number;
  y: number;
}

export const MAX_ZOOM = 4;
export const MAX_ANGLE = 45;
export const START: CropState = { zoom: 1, angle: 0, quarter: 0, x: 0, y: 0 };

const rad = (deg: number) => (deg * Math.PI) / 180;

/** The picture's width and height once turned by its quarter turns. */
function turned(w: number, h: number, quarter: number) {
  return quarter % 2 ? { w: h, h: w } : { w, h };
}

/** The frame's half-extent along the picture's own axes, when the picture is turned by `angle`. */
const halfExtent = (frame: number, angle: number) => (frame / 2) * (Math.abs(Math.cos(rad(angle))) + Math.abs(Math.sin(rad(angle))));

/** Picture pixels to frame pixels: covers the frame at zoom 1, whatever the rotation. */
export function scaleOf(s: CropState, img: { w: number; h: number }, frame: number): number {
  const t = turned(img.w, img.h, s.quarter);
  const e = halfExtent(frame, s.angle) * 2;
  return Math.max(e / t.w, e / t.h) * s.zoom;
}

/**
 * Keeps the frame inside the picture: moves (x, y) as little as needed. Checked along the
 * picture's own axes, against the frame's extent there, so the corners stay covered.
 */
export function clampPan(s: CropState, img: { w: number; h: number }, frame: number): CropState {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, s.zoom));
  const angle = Math.min(MAX_ANGLE, Math.max(-MAX_ANGLE, s.angle));
  const quarter = ((Math.round(s.quarter) % 4) + 4) % 4;
  const n = { ...s, zoom, angle, quarter };
  const k = scaleOf(n, img, frame);
  const t = turned(img.w, img.h, quarter);
  const e = halfExtent(frame, angle);
  const limX = Math.max(0, (t.w * k) / 2 - e);
  const limY = Math.max(0, (t.h * k) / 2 - e);
  // Into the picture's axes (undo the fine rotation), clamp, and back.
  const a = rad(angle);
  const u = s.x * Math.cos(a) + s.y * Math.sin(a);
  const v = -s.x * Math.sin(a) + s.y * Math.cos(a);
  const cu = Math.min(limX, Math.max(-limX, u));
  const cv = Math.min(limY, Math.max(-limY, v));
  return { ...n, x: cu * Math.cos(a) - cv * Math.sin(a), y: cu * Math.sin(a) + cv * Math.cos(a) };
}

/** Draws the framed picture onto a square canvas context of `size` pixels. */
export function drawCrop(
  ctx: Pick<CanvasRenderingContext2D, "setTransform" | "translate" | "rotate" | "scale" | "drawImage" | "clearRect" | "imageSmoothingQuality">,
  image: CanvasImageSource & { width: number; height: number },
  s: CropState,
  frame: number,
  size: number,
) {
  const out = size / frame;
  const k = scaleOf(s, { w: image.width, h: image.height }, frame);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingQuality = "high";
  ctx.translate(size / 2 + s.x * out, size / 2 + s.y * out);
  ctx.rotate(rad(s.quarter * 90 + s.angle));
  ctx.scale(k * out, k * out);
  ctx.drawImage(image, -image.width / 2, -image.height / 2);
}
