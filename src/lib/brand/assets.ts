import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";

export type AssetKind = "LOGO" | "LOGO_DARK" | "ICON";
export const ASSET_PATH: Record<AssetKind, string> = { LOGO: "logo", LOGO_DARK: "logo-dark", ICON: "icon" };
export const ASSET_KIND: Record<string, AssetKind> = { logo: "LOGO", "logo-dark": "LOGO_DARK", icon: "ICON" };

export interface Brand {
  /** Image URLs (with a content hash, so they can be cached for good), or null when not uploaded. */
  logo: string | null;
  logoDark: string | null;
  icon: string | null;
}

/** The team's uploaded images, as URLs. Loads hashes only, never the image bytes. */
export const getBrand = cache(async (): Promise<Brand> => {
  const rows = await prisma.teamAsset.findMany({ select: { kind: true, hash: true } });
  const url = (kind: AssetKind) => {
    const row = rows.find((r) => r.kind === kind);
    return row ? `/brand/${ASSET_PATH[kind]}?v=${row.hash}` : null;
  };
  return { logo: url("LOGO"), logoDark: url("LOGO_DARK"), icon: url("ICON") };
});
