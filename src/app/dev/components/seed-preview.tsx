"use client";

import { useMemo, useState } from "react";
import { schemeCss } from "@/lib/theme/scheme";

const PRESETS = [
  { label: "Team 1619 Colorado Sky", color: "#6f94e6" },
  { label: "Gold", color: "#ffcc00" },
  { label: "Cardinal", color: "#c8102e" },
  { label: "Forest", color: "#00843d" },
  { label: "M3 baseline", color: "#6750a4" },
];

/**
 * Renders its children in any team's scheme: the color is turned into M3 roles in the
 * browser, scoped to this wrapper, so the rest of the page keeps the instance's own scheme.
 */
export function SeedPreview({ initial, children }: { initial: string; children: React.ReactNode }) {
  const [seed, setSeed] = useState(initial);
  const css = useMemo(() => schemeCss(seed, ".seed-preview"), [seed]);
  return (
    <div className="seed-preview rounded-shape-lg bg-surface text-on-surface [--field-bg:var(--md-sys-color-surface)]">
      <style>{css}</style>
      <div className="flex flex-wrap items-center gap-3 border-b border-outline-variant p-4">
        <label className="flex items-center gap-2 text-label-l">
          Brand color
          <input
            type="color"
            value={seed}
            onChange={(e) => setSeed(e.target.value)}
            className="h-10 w-14 cursor-pointer rounded-shape-xs border border-outline bg-transparent"
          />
        </label>
        <code className="text-body-m" data-numeric>
          {seed}
        </code>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.color}
              type="button"
              onClick={() => setSeed(p.color)}
              aria-pressed={seed === p.color}
              className="state-layer focus-ring inline-flex h-8 items-center gap-2 rounded-shape-sm border border-outline-variant px-3 text-label-l aria-pressed:bg-secondary-container aria-pressed:text-on-secondary-container"
            >
              <span aria-hidden className="size-3 rounded-shape-full" style={{ background: p.color }} />
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}
