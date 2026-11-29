import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import "./globals.css";
import { getBrand } from "@/lib/brand/assets";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { parseThemeMode, THEME_COOKIE, themeAttribute } from "@/lib/theme/mode";
import { schemeColors, schemeCss } from "@/lib/theme/scheme";

export async function generateMetadata(): Promise<Metadata> {
  // The team name lives in the database, which a build has no access to: read it per request.
  await connection();
  const [team, brand] = await Promise.all([getTeam().then(teamLabel), getBrand()]);
  return {
    title: `${team} · OtterSchedule`,
    description: `Build-season shift signup for ${team}`,
    // The team's square icon, when one is uploaded, for the browser tab and home screen.
    ...(brand.icon ? { icons: { icon: brand.icon, apple: brand.icon } } : {}),
  };
}

export async function generateViewport(): Promise<Viewport> {
  await connection();
  const { brandColor } = await getTeam();
  return {
    width: "device-width",
    initialScale: 1,
    // The browser chrome on phones matches the app's surface, light and dark.
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: schemeColors(brandColor, false)["--md-sys-color-surface"] },
      { media: "(prefers-color-scheme: dark)", color: schemeColors(brandColor, true)["--md-sys-color-surface"] },
    ],
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const [{ brandColor }, jar] = await Promise.all([getTeam(), cookies()]);
  const mode = parseThemeMode(jar.get(THEME_COOKIE)?.value);
  return (
    <html lang="en" data-theme={themeAttribute(mode)} suppressHydrationWarning>
      <head>
        {/* The team's Material 3 color scheme, generated from its brand color. */}
        <style id="m3-scheme" dangerouslySetInnerHTML={{ __html: schemeCss(brandColor) }} />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
