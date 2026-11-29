/**
 * Material 3 color scheme from the team's brand color, as CSS custom properties. Pure and
 * deterministic, so it runs on the server per request (cached per color) and in the dev
 * gallery's live preview.
 *
 * The Fidelity variant keeps the team's own color recognizable: it becomes the primary
 * container, and primary is a deeper or lighter tone of it with text contrast guaranteed.
 * Success and warning are custom colors harmonized toward the brand hue, as M3 recommends,
 * with their containers kept calm so "goal met" never outshouts an error.
 * Text on containers (selected chips, segments, tonal buttons) is lifted to at least 7:1
 * where the palette allows, so a selected state never reads dimmer than an unselected one.
 * A medium-contrast scheme is emitted for `prefers-contrast: more`.
 */
import {
  argbFromHex,
  Blend,
  Contrast,
  DynamicScheme,
  hexFromArgb,
  Hct,
  MaterialDynamicColors,
  SchemeFidelity,
  TonalPalette,
} from "@material/material-color-utilities";

export const DEFAULT_SEED = "#6750a4";
const HEX = /^#[0-9a-f]{6}$/i;

/** Every M3 color role we expose, as `--md-sys-color-<kebab name>`. */
export const ROLES = [
  "primary",
  "onPrimary",
  "primaryContainer",
  "onPrimaryContainer",
  "inversePrimary",
  "secondary",
  "onSecondary",
  "secondaryContainer",
  "onSecondaryContainer",
  "tertiary",
  "onTertiary",
  "tertiaryContainer",
  "onTertiaryContainer",
  "error",
  "onError",
  "errorContainer",
  "onErrorContainer",
  "surface",
  "onSurface",
  "surfaceVariant",
  "onSurfaceVariant",
  "surfaceDim",
  "surfaceBright",
  "surfaceContainerLowest",
  "surfaceContainerLow",
  "surfaceContainer",
  "surfaceContainerHigh",
  "surfaceContainerHighest",
  "inverseSurface",
  "inverseOnSurface",
  "outline",
  "outlineVariant",
  "shadow",
  "scrim",
] as const;
export type Role = (typeof ROLES)[number];

/** Custom (non-M3) colors for states the app shows: goals met, below-minimum warnings. */
const CUSTOM = [
  { name: "success", value: "#1e8e3e" },
  { name: "warning", value: "#b06000" },
] as const;

export type SchemeColors = Record<string, string>;

/**
 * The tone of `palette` for text on a container of `containerArgb`: the first of the
 * near-black (or near-white) tones that reaches `target` contrast, else the strongest.
 */
function onTone(containerArgb: number, target: number): number {
  const bg = Hct.fromInt(containerArgb).tone;
  const candidates = bg >= 50 ? [10, 5, 0] : [90, 95, 100];
  return candidates.find((t) => Contrast.ratioOfTones(bg, t) >= target) ?? candidates[candidates.length - 1];
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

export function normalizeSeed(seed: string | null | undefined): string {
  const s = (seed ?? "").trim();
  return HEX.test(s) ? s.toLowerCase() : DEFAULT_SEED;
}

/** The scheme's colors, keyed by CSS custom property name. */
export function schemeColors(seed: string, dark: boolean, contrastLevel = 0): SchemeColors {
  const source = argbFromHex(normalizeSeed(seed));
  const scheme: DynamicScheme = new SchemeFidelity(Hct.fromInt(source), dark, contrastLevel);
  const out: SchemeColors = {};
  for (const role of ROLES) {
    out[`--md-sys-color-${kebab(role)}`] = hexFromArgb(MaterialDynamicColors[role].getArgb(scheme));
  }
  const target = contrastLevel > 0 ? 10 : 7;
  const containers = [
    ["primary", scheme.primaryPalette],
    ["secondary", scheme.secondaryPalette],
    ["tertiary", scheme.tertiaryPalette],
    ["error", scheme.errorPalette],
  ] as const;
  for (const [name, palette] of containers) {
    const container = MaterialDynamicColors[`${name}Container`].getArgb(scheme);
    out[`--md-sys-color-on-${name}-container`] = hexFromArgb(palette.tone(onTone(container, target)));
  }
  for (const c of CUSTOM) {
    // Harmonized toward the brand hue; the accent keeps some chroma, the container stays calm.
    const hct = Hct.fromInt(Blend.harmonize(argbFromHex(c.value), source));
    const accent = TonalPalette.fromHueAndChroma(hct.hue, Math.min(hct.chroma, 48));
    const calm = TonalPalette.fromHueAndChroma(hct.hue, Math.min(hct.chroma, 24));
    const containerTone = dark ? 30 : 90;
    out[`--md-sys-color-${c.name}`] = hexFromArgb(accent.tone(dark ? 80 : 40));
    out[`--md-sys-color-on-${c.name}`] = hexFromArgb(accent.tone(dark ? 20 : 100));
    out[`--md-sys-color-${c.name}-container`] = hexFromArgb(calm.tone(containerTone));
    out[`--md-sys-color-on-${c.name}-container`] = hexFromArgb(calm.tone(onTone(calm.tone(containerTone), target)));
  }
  return out;
}

const block = (selector: string, vars: SchemeColors, extra = "") =>
  `${selector}{${Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(";")}${extra}}`;

const cache = new Map<string, string>();

/**
 * The full stylesheet: light by default, dark under `data-theme="dark"` or the system
 * preference (unless `data-theme="light"`), and medium contrast for `prefers-contrast: more`.
 * `scope` is the selector the light scheme lives on (`:root` for the page, or a wrapper for
 * a live preview).
 */
export function schemeCss(seed: string, scope = ":root"): string {
  const key = `${normalizeSeed(seed)}|${scope}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const light = schemeColors(seed, false);
  const dark = schemeColors(seed, true);
  const lightMore = schemeColors(seed, false, 0.5);
  const darkMore = schemeColors(seed, true, 0.5);
  const root = scope === ":root";
  // The theme choice lives on <html>, so scoped previews follow it too.
  const forced = (mode: "dark" | "light") => (root ? `:root[data-theme="${mode}"]` : `:root[data-theme="${mode}"] ${scope}`);
  const auto = root ? `:root:not([data-theme="light"])` : `:root:not([data-theme="light"]) ${scope}`;
  const css = [
    block(scope, light, ";color-scheme:light"),
    block(forced("dark"), dark, ";color-scheme:dark"),
    `@media (prefers-color-scheme:dark){${block(auto, dark, ";color-scheme:dark")}}`,
    `@media (prefers-contrast:more){${block(scope, lightMore)}${block(forced("dark"), darkMore)}}`,
    `@media (prefers-contrast:more) and (prefers-color-scheme:dark){${block(auto, darkMore)}}`,
  ].join("\n");
  if (cache.size > 50) cache.clear();
  cache.set(key, css);
  return css;
}

/** Just the dark scheme on one element, whatever the page's theme: for previewing a dark-mode logo. */
export function darkSchemeCss(seed: string, scope: string): string {
  return block(scope, schemeColors(seed, true), ";color-scheme:dark");
}
