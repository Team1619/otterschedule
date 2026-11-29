import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/session";

/**
 * A person's picture, for signed-in people only (never feeds, Slack or the public sign-in
 * page). The URL carries a content hash, so the browser may keep it, privately, for a year.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!(await getViewer())) return notFound();
  const photo = await prisma.personPhoto.findFirst({ where: { personId: (await params).id, person: { active: true } } });
  if (!photo) return notFound();
  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.contentType,
      "Content-Length": String(photo.data.length),
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
