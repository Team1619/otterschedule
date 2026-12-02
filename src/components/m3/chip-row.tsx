"use client";

import { Children, useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const FADE = 32; // px, the width of each edge fade

/**
 * A row of chips that scrolls sideways, such as the subteam filter on Coverage. No scrollbar:
 * chips that don't fit fade out at the edge, on the side where more are hidden (`.m3-chip-row`
 * in globals.css; this sets the fade widths as it scrolls). The selected chip (`aria-current`
 * or a checked input) scrolls into view on load. Bleeds to the screen edge: place it in a
 * column with 16px side padding.
 */
export function ChipRow({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const row = ref.current;
    if (!row) return;

    // Center the selected chip without scrolling the page (works the same in RTL).
    const selected = row.querySelector<HTMLElement>('[aria-current]:not([aria-current="false"]), label:has(:checked)');
    if (selected && row.scrollWidth > row.clientWidth) {
      const r = row.getBoundingClientRect();
      const c = selected.getBoundingClientRect();
      row.scrollBy({ left: c.left + c.width / 2 - (r.left + r.width / 2), behavior: "instant" });
    }

    // Fade each edge by how far more chips reach past it, up to FADE.
    const update = () => {
      const scrolled = Math.abs(row.scrollLeft); // negative in RTL
      const left = row.scrollWidth - row.clientWidth - scrolled;
      row.style.setProperty("--chip-fade-start", `${Math.min(scrolled, FADE)}px`);
      row.style.setProperty("--chip-fade-end", `${Math.max(0, Math.min(left, FADE))}px`);
    };
    update();
    row.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(row);
    return () => {
      row.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  return (
    <nav ref={ref} aria-label={label} className={cn("m3-chip-row -mx-4", className)} data-testid="chip-row">
      <ul className="flex w-max gap-2 px-4 py-2">
        {Children.map(children, (child) => (child == null || child === false ? null : <li>{child}</li>))}
      </ul>
    </nav>
  );
}
