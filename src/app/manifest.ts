import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getBrand } from "@/lib/brand/assets";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { schemeColors } from "@/lib/theme/scheme";

/**
 * The web app manifest: lets people add OtterSchedule to a phone's home screen as an app,
 * which iPhones and iPads require before they show notifications.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  await connection();
  const [team, brand] = await Promise.all([getTeam(), getBrand()]);
  const surface = schemeColors(team.brandColor, false)["--md-sys-color-surface"];
  return {
    name: `${teamLabel(team)} · OtterSchedule`,
    short_name: teamLabel(team),
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: surface,
    theme_color: surface,
    ...(brand.icon ? { icons: [{ src: brand.icon, sizes: "any", purpose: "any" }] } : {}),
  };
}
