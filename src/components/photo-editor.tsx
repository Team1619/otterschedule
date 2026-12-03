"use client";

import { useEffect, useRef, useState } from "react";
import { Button, IconButton } from "@/components/m3";
import { Dialog } from "@/components/m3/dialog";
import { clampPan, drawCrop, MAX_ANGLE, MAX_ZOOM, START, type CropState } from "@/lib/images/crop";
import { cn } from "@/lib/utils";

/** The frame's size in its own units; the canvas scales it to whatever room it has. */
const FRAME = 300;
/** What is uploaded: a square this many pixels across (the server stores 512 at most). */
export const OUTPUT_SIZE = 512;

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** Renders the framed picture to a square OUTPUT_SIZE file: WebP, or JPEG where a browser can't write WebP. */
export async function renderCrop(image: ImageBitmap, s: CropState, name: string): Promise<File | null> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawCrop(ctx, image, s, FRAME, OUTPUT_SIZE);
  let blob = await toBlob(canvas, "image/webp", 0.9);
  if (!blob || blob.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", 0.9);
  if (!blob) return null;
  return new File([blob], `${name.replace(/\.[^.]+$/, "")}.${blob.type === "image/webp" ? "webp" : "jpg"}`, { type: blob.type });
}

/**
 * Crop and straighten a profile picture before upload: a square frame with a round preview of
 * the avatar. Drag (or the arrow keys) to move, pinch, the mouse wheel, + and − or the slider
 * to zoom; a slider straightens by up to 45° either way and buttons turn by 90°. The picture
 * always covers the frame. Full screen on phones, a dialog on larger screens.
 */
export function PhotoEditor({
  image,
  initial = START,
  onSave,
  onCancel,
}: {
  image: ImageBitmap;
  initial?: CropState;
  onSave: (s: CropState) => void;
  onCancel: () => void;
}) {
  const size = { w: image.width, h: image.height };
  const [s, setS] = useState<CropState>(() => clampPan(initial, size, FRAME));
  const set = (next: Partial<CropState> | ((p: CropState) => Partial<CropState>)) =>
    setS((p) => clampPan({ ...p, ...(typeof next === "function" ? next(p) : next) }, size, FRAME));
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // Draw on every change, at the screen's pixel density.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const px = Math.round((c.clientWidth || FRAME) * (window.devicePixelRatio || 1));
    if (c.width !== px) c.width = c.height = px;
    const ctx = c.getContext("2d");
    if (ctx) drawCrop(ctx, image, s, FRAME, px);
  }, [image, s]);

  // The wheel zooms; it needs a non-passive listener to keep the page from scrolling.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      set((p) => ({ zoom: p.zoom * Math.exp(-e.deltaY * 0.0015) }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- set only closes over the image size
  }, []);

  /** Screen pixels to frame units. */
  const unit = () => FRAME / (frame.current?.clientWidth || FRAME);
  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  return (
    <Dialog
      open
      onClose={onCancel}
      title="Crop and straighten"
      className="max-medium:m-0 max-medium:h-dvh max-medium:max-h-none max-medium:w-full max-medium:max-w-none max-medium:rounded-none"
      actions={
        <>
          <Button variant="text" onClick={onCancel} data-testid="photo-cancel">
            Cancel
          </Button>
          <Button variant="filled" onClick={() => onSave(s)} data-testid="photo-save">
            Use this picture
          </Button>
        </>
      }
    >
      <div className="space-y-4" data-testid="photo-editor">
        <div
          ref={frame}
          tabIndex={0}
          role="group"
          aria-label="Picture. Drag or use the arrow keys to move it; plus and minus zoom."
          data-testid="photo-frame"
          className="focus-ring relative mx-auto aspect-square w-full max-w-80 cursor-grab touch-none overflow-hidden rounded-shape-md bg-surface-container-highest select-none active:cursor-grabbing"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          }}
          onPointerMove={(e) => {
            const prev = pointers.current.get(e.pointerId);
            if (!prev) return;
            const before = spread();
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pointers.current.size >= 2) {
              const after = spread();
              if (before > 0) set((p) => ({ zoom: (p.zoom * after) / before }));
            } else {
              const k = unit();
              set((p) => ({ x: p.x + (e.clientX - prev.x) * k, y: p.y + (e.clientY - prev.y) * k }));
            }
          }}
          onPointerUp={(e) => pointers.current.delete(e.pointerId)}
          onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 40 : 10;
            const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
            if (moves[e.key]) set((p) => ({ x: p.x + moves[e.key][0], y: p.y + moves[e.key][1] }));
            else if (e.key === "+" || e.key === "=") set((p) => ({ zoom: p.zoom + 0.1 }));
            else if (e.key === "-" || e.key === "_") set((p) => ({ zoom: p.zoom - 0.1 }));
            else return;
            e.preventDefault();
          }}
        >
          <canvas ref={canvas} className="block size-full" aria-hidden />
          {/* The round avatar: everything outside the circle is dimmed. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_100vmax] shadow-scrim/50 ring-2 ring-inverse-on-surface/80" />
        </div>

        <Slider
          label="Zoom"
          min={100}
          max={MAX_ZOOM * 100}
          step={1}
          value={Math.round(s.zoom * 100)}
          text={`${Math.round(s.zoom * 100)}%`}
          spoken={`${Math.round(s.zoom * 100)} percent`}
          onChange={(v) => set({ zoom: v / 100 })}
          testId="photo-zoom"
        />
        <Slider
          label="Rotation"
          min={-MAX_ANGLE}
          max={MAX_ANGLE}
          step={1}
          value={Math.round(s.angle)}
          text={`${Math.round(s.angle)}°`}
          spoken={`${Math.round(s.angle)} degrees`}
          onChange={(v) => set({ angle: v })}
          testId="photo-rotation"
        />
        <div className="flex flex-wrap items-center gap-1">
          <IconButton icon="rotate_left" label="Turn left" onClick={() => set((p) => ({ quarter: p.quarter + 3 }))} data-testid="photo-turn-left" />
          <IconButton icon="rotate_right" label="Turn right" onClick={() => set((p) => ({ quarter: p.quarter + 1 }))} data-testid="photo-turn-right" />
          <Button variant="text" icon="refresh" onClick={() => setS(START)} className="ml-auto" data-testid="photo-reset">
            Reset
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** A labeled native range input, M3 colors, with its value beside the label. */
function Slider({
  label,
  text,
  spoken,
  onChange,
  testId,
  className,
  ...range
}: {
  label: string;
  text: string;
  spoken: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  testId: string;
  className?: string;
}) {
  return (
    <label className={cn("block space-y-1", className)}>
      <span className="flex justify-between text-label-l text-on-surface">
        {label}
        <span className="text-on-surface-variant" data-numeric aria-hidden>
          {text}
        </span>
      </span>
      <input
        type="range"
        {...range}
        aria-valuetext={spoken}
        data-testid={testId}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        className="block h-10 w-full cursor-pointer accent-primary"
      />
    </label>
  );
}
