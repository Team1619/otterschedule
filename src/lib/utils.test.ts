import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("keeps an M3 type size and a color together, and lets the later shape or elevation win", () => {
    expect(cn("text-title-m text-on-surface")).toBe("text-title-m text-on-surface");
    expect(cn("text-body-m", "text-label-l")).toBe("text-label-l");
    expect(cn("rounded-shape-xl", "rounded-shape-full")).toBe("rounded-shape-full");
    expect(cn("shadow-elevation-1", "shadow-elevation-3")).toBe("shadow-elevation-3");
    expect(cn("bg-primary", "bg-secondary-container")).toBe("bg-secondary-container");
  });
});
