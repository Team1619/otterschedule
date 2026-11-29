"use client";

import { THEME_COOKIE, type ThemeMode } from "@/lib/theme/mode";
import { SegmentedButton } from "./segmented-button";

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
      onChange={(e) => {
        const next = e.currentTarget.value as ThemeMode;
        document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
        if (next === "system") delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = next;
      }}
    />
  );
}
