import { feedForToken } from "@/lib/calendar/feed";

export const dynamic = "force-dynamic";

/**
 * Private calendar feed: /cal/<token>.ics. No sign-in (calendar apps cannot sign in); the
 * long random token is the only key. Unknown tokens get a plain 404, the same as a reset one.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const token = file.endsWith(".ics") ? file.slice(0, -4) : file;
  const feed = await feedForToken(token);
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
  if (!feed) return new Response("Not found", { status: 404, headers });
  return new Response(feed, {
    headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="otterschedule.ics"' },
  });
}
