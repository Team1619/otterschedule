import { describe, expect, it } from "vitest";
import { argbFromHex, Hct } from "@material/material-color-utilities";
import { parseThemeMode, themeAttribute } from "./mode";
import { DEFAULT_SEED, ROLES, normalizeSeed, schemeColors, schemeCss } from "./scheme";

const ratio = (a: string, b: string) => {
  const tone = (hex: string) => {
    const argb = argbFromHex(hex);
    const lin = [16, 8, 0].map((s) => {
      const c = ((argb >> s) & 255) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const [l1, l2] = [tone(a), tone(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

const PAIRS = [
  ["primary", "on-primary"],
  ["primary-container", "on-primary-container"],
  ["secondary-container", "on-secondary-container"],
  ["error", "on-error"],
  ["error-container", "on-error-container"],
  ["surface", "on-surface"],
  ["surface", "on-surface-variant"],
  ["surface-container-highest", "on-surface"],
  ["surface-container", "on-surface-variant"],
  ["inverse-surface", "inverse-on-surface"],
  ["success-container", "on-success-container"],
  ["warning-container", "on-warning-container"],
] as const;

describe("color scheme from the team color", () => {
  const seeds = ["#6f94e6", "#ffcc00", "#c8102e", "#00843d", "#000000", DEFAULT_SEED];

  it("keeps Team 1619's Colorado Sky as the primary container (Fidelity)", () => {
    expect(schemeColors("#6F94E6", false)["--md-sys-color-primary-container"]).toBe("#6f94e6");
    expect(schemeColors("#6F94E6", false)["--md-sys-color-primary"]).toBe("#345caa");
  });

  it("emits every role, in light and dark", () => {
    const light = schemeColors("#6f94e6", false);
    for (const r of ROLES) expect(light).toHaveProperty(`--md-sys-color-${r.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`);
    expect(light["--md-sys-color-surface"]).not.toBe(schemeColors("#6f94e6", true)["--md-sys-color-surface"]);
  });

  it("gives text at least 4.5:1 on its surface for any team color, light and dark", () => {
    for (const seed of seeds) {
      for (const dark of [false, true]) {
        const c = schemeColors(seed, dark);
        for (const [bg, fg] of PAIRS) {
          const r = ratio(c[`--md-sys-color-${bg}`], c[`--md-sys-color-${fg}`]);
          expect(r, `${seed} ${dark ? "dark" : "light"} ${fg} on ${bg}: ${r.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("lifts text on containers to 7:1 where the palette allows (selected states stay crisp)", () => {
    for (const seed of seeds) {
      for (const dark of [false, true]) {
        const c = schemeColors(seed, dark);
        for (const name of ["secondary", "tertiary", "error", "success", "warning"]) {
          const on = c[`--md-sys-color-on-${name}-container`];
          const r = ratio(c[`--md-sys-color-${name}-container`], on);
          // A mid-tone container cannot reach 7:1; then the text is as strong as it gets.
          const strongest = on === "#000000" || on === "#ffffff";
          expect(r >= 7 || (strongest && r >= 4.5), `${seed} ${dark ? "dark" : "light"} on-${name}-container: ${r.toFixed(2)} (${on})`).toBe(true);
        }
      }
    }
  });

  it("keeps the season map and Home's next-shift card readable for any team color (WCAG 2.2 AA)", () => {
    // [foreground, background, minimum]: 4.5 for text, 3 for icons and the map's color blocks.
    const USED = [
      ["on-secondary-container", "secondary-container", 4.5], // Home: "Change or drop" on the card
      ["primary", "surface-container-lowest", 3], // Signed up on a meeting day, and next to a competition band
      ["primary", "secondary-container", 3], // Signed up on a full day
      ["primary", "surface-container-high", 3], // Signed up on a no-meeting day's stripes
      ["tertiary", "surface-container-lowest", 4.5], // Competition label and outline
    ] as const;
    for (const seed of seeds) {
      for (const dark of [false, true]) {
        const c = schemeColors(seed, dark);
        for (const [fg, bg, min] of USED) {
          const r = ratio(c[`--md-sys-color-${fg}`], c[`--md-sys-color-${bg}`]);
          expect(r, `${seed} ${dark ? "dark" : "light"} ${fg} on ${bg}: ${r.toFixed(2)}`).toBeGreaterThanOrEqual(min);
        }
      }
    }
  });

  it("keeps the success container calmer than the error container", () => {
    const chroma = (hex: string) => Hct.fromInt(argbFromHex(hex)).chroma;
    for (const seed of seeds) {
      const c = schemeColors(seed, false);
      expect(chroma(c["--md-sys-color-success-container"])).toBeLessThanOrEqual(26);
      expect(chroma(c["--md-sys-color-warning-container"])).toBeLessThanOrEqual(26);
    }
  });

  it("raises contrast for prefers-contrast: more", () => {
    const std = schemeColors("#6f94e6", false, 0);
    const more = schemeColors("#6f94e6", false, 0.5);
    const r = (c: Record<string, string>) => ratio(c["--md-sys-color-surface"], c["--md-sys-color-on-surface-variant"]);
    expect(r(more)).toBeGreaterThan(r(std));
  });

  it("falls back to the default seed for anything that is not #rrggbb", () => {
    expect(normalizeSeed("blue")).toBe(DEFAULT_SEED);
    expect(normalizeSeed(" #ABCDEF ")).toBe("#abcdef");
    expect(normalizeSeed(undefined)).toBe(DEFAULT_SEED);
  });

  it("writes light, forced dark, system dark and high-contrast blocks, scoped when asked", () => {
    const css = schemeCss("#6f94e6");
    expect(css).toContain(':root{--md-sys-color-primary:#345caa');
    expect(css).toContain(':root[data-theme="dark"]{');
    expect(css).toContain('@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){');
    expect(css).toContain("@media (prefers-contrast:more)");
    const scoped = schemeCss("#00843d", ".preview");
    expect(scoped.startsWith(".preview{")).toBe(true);
    expect(scoped).toContain(':root[data-theme="dark"] .preview{');
    expect(scoped).toContain(':root:not([data-theme="light"]) .preview{');
    expect(scoped).not.toMatch(/(^|\})\s*:root\{/);
  });
});

describe("theme mode", () => {
  it("defaults to system and maps to the html attribute", () => {
    expect(parseThemeMode("dark")).toBe("dark");
    expect(parseThemeMode("purple")).toBe("system");
    expect(parseThemeMode(undefined)).toBe("system");
    expect(themeAttribute("system")).toBeUndefined();
    expect(themeAttribute("light")).toBe("light");
  });
});
