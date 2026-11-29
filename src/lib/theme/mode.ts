/** The viewer's light/dark choice, kept in a cookie so the server renders the right scheme. */
export const THEME_COOKIE = "theme";
export const THEME_MODES = ["system", "light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export function parseThemeMode(value: string | undefined | null): ThemeMode {
  return (THEME_MODES as readonly string[]).includes(value ?? "") ? (value as ThemeMode) : "system";
}

/** The `data-theme` attribute for <html>: absent for "system", so the media query decides. */
export function themeAttribute(mode: ThemeMode): "light" | "dark" | undefined {
  return mode === "system" ? undefined : mode;
}
