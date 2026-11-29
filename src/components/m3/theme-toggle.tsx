"use client";

import { useState } from "react";
import { THEME_COOKIE, type ThemeMode } from "@/lib/theme/mode";
import { IconButton } from "./icon-button";
import { SegmentedButton } from "./segmented-button";

function apply(next: ThemeMode) {
  document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  if (next === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = next;
}

/**
 * Light / Dark / Device. The choice applies at once and is kept in a cookie for a year, so
 * the server renders the same scheme on the next visit (no flash).
 */
export function ThemeToggle({ mode }: { mode: ThemeMode }) {
  return (
    <SegmentedButton
      name="theme"
      legend="Color theme"
      value={mode}
      options={[
        { value: "light", label: "Light", icon: "light_mode" },
        { value: "dark", label: "Dark", icon: "dark_mode" },
        { value: "system", label: "Device", icon: "brightness_auto" },
      ]}
      onChange={(e) => apply(e.currentTarget.value as ThemeMode)}
    />
  );
}

const NEXT: Record<ThemeMode, ThemeMode> = { system: "light", light: "dark", dark: "system" };
const NAME: Record<ThemeMode, string> = { system: "Device", light: "Light", dark: "Dark" };

/** The same choice as one icon button for the top app bar: Device, then Light, then Dark. */
export function ThemeCycleButton({ mode: initial }: { mode: ThemeMode }) {
  const [mode, setMode] = useState(initial);
  return (
    <IconButton
      icon={mode === "light" ? "light_mode" : mode === "dark" ? "dark_mode" : "brightness_auto"}
      label={`Theme: ${NAME[mode]}. Change to ${NAME[NEXT[mode]]}`}
      onClick={() => {
        const next = NEXT[mode];
        apply(next);
        setMode(next);
      }}
    />
  );
}
