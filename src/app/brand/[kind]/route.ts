import { ASSET_KIND } from "@/lib/brand/assets";
import { prisma } from "@/lib/db";

/**
 * The team's logo, dark-mode logo and icon: public, because the sign-in page shows them. URLs
 * carry a content hash, so a response can be cached for a year. SVGs are served with a
 * policy that blocks scripts and every outside request, in case one is opened directly.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const kind = ASSET_KIND[(await params).kind];
  const asset = kind ? await prisma.teamAsset.findUnique({ where: { kind } }) : null;
  if (!asset) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(asset.data), {
    headers: {
      "Content-Type": asset.contentType,
      "Content-Length": String(asset.data.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
