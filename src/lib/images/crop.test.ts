import { describe, expect, it } from "vitest";
import { clampPan, MAX_ZOOM, scaleOf, START } from "./crop";

const frame = 300;
const wide = { w: 1200, h: 600 };

/** Whether the frame's four corners fall inside the picture, for a state. */
function covered(s: typeof START, img: { w: number; h: number }) {
  const k = scaleOf(s, img, frame);
  const a = ((s.quarter * 90 + s.angle) * Math.PI) / 180;
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].every(([cx, cy]) => {
    // A frame corner, relative to the picture's center, in picture pixels.
    const dx = (cx * frame) / 2 - s.x;
    const dy = (cy * frame) / 2 - s.y;
    const u = (dx * Math.cos(a) + dy * Math.sin(a)) / k;
    const v = (-dx * Math.sin(a) + dy * Math.cos(a)) / k;
    return Math.abs(u) <= img.w / 2 + 1e-6 && Math.abs(v) <= img.h / 2 + 1e-6;
  });
}

describe("profile picture crop", () => {
  it("at zoom 1 the picture just covers the frame: its short side fits", () => {
    expect(scaleOf(START, wide, frame)).toBeCloseTo(0.5); // 600 px tall → 300
    expect(scaleOf({ ...START, quarter: 1 }, wide, frame)).toBeCloseTo(0.5); // turned on its side: still 600 across
    expect(scaleOf({ ...START, zoom: 2 }, wide, frame)).toBeCloseTo(1);
  });

  it("a rotated picture scales up so the corners never show", () => {
    for (const angle of [-45, -17, 3, 30, 45]) {
      const s = { ...START, angle };
      expect(scaleOf(s, wide, frame)).toBeGreaterThan(0.5 - 1e-9);
      expect(covered(s, wide), `angle ${angle}`).toBe(true);
    }
  });

  it("moving is clamped so the frame stays inside the picture, at any zoom, angle and quarter turn", () => {
    for (const angle of [0, 12, -33, 45]) {
      for (const quarter of [0, 1, 2, 3]) {
        for (const zoom of [1, 1.5, 3]) {
          for (const [x, y] of [
            [1000, 0],
            [0, -1000],
            [700, 700],
            [-400, 90],
          ]) {
            const s = clampPan({ zoom, angle, quarter, x, y }, wide, frame);
            expect(covered(s, wide), JSON.stringify({ angle, quarter, zoom, x, y })).toBe(true);
          }
        }
      }
    }
  });

  it("leaves a move alone when it is already inside, and keeps zoom, angle and turns in range", () => {
    expect(clampPan({ ...START, x: 100, y: 0 }, wide, frame)).toMatchObject({ x: 100, y: 0 });
    expect(clampPan({ zoom: 9, angle: 80, quarter: -1, x: 0, y: 0 }, wide, frame)).toMatchObject({ zoom: MAX_ZOOM, angle: 45, quarter: 3 });
    expect(clampPan({ ...START, zoom: 0.2 }, wide, frame).zoom).toBe(1);
  });
});
