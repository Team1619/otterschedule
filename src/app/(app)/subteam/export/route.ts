import { prisma } from "@/lib/db";
import { formatDateOnly, formatTime } from "@/lib/dates";
import { toCsv } from "@/lib/csv-out";
import { canViewSubteam } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { getViewer } from "@/lib/session";
import { underSubteam } from "@/lib/signups/subteams";

export const dynamic = "force-dynamic";

/**
 * CSV export of one subteam's signups for the season, for its leads and planners:
 * date, times, shift, name, member or mentor. Never emails, reasons or notes.
 */
export async function GET(req: Request) {
  const viewer = await getViewer();
  if (!viewer) return new Response("Sign in first.", { status: 401 });
  const subteamId = new URL(req.url).searchParams.get("subteam") ?? "";
  if (!canViewSubteam(viewer, subteamId)) return new Response("Not found", { status: 404 });
  const season = await getActiveSeason();
  const subteam = season ? await prisma.subteam.findFirst({ where: { id: subteamId, seasonId: season.id } }) : null;
  if (!subteam) return new Response("Not found", { status: 404 });

  const signups = await prisma.signup.findMany({
    where: { ...underSubteam(subteamId), status: { in: ["PLANNED", "ATTENDED"] }, person: { active: true }, shift: { status: "OPEN" } },
    select: {
      person: { select: { displayName: true, kind: true } },
      shift: { select: { name: true, localDate: true, startLocal: true, endLocal: true, startsAt: true } },
    },
  });
  signups.sort(
    (a, b) => a.shift.startsAt.getTime() - b.shift.startsAt.getTime() || a.person.displayName.localeCompare(b.person.displayName),
  );
  const rows = [
    ["date", "start", "end", "shift", "name", "role"],
    ...signups.map((s) => [
      formatDateOnly(s.shift.localDate),
      formatTime(s.shift.startLocal),
      formatTime(s.shift.endLocal),
      s.shift.name,
      s.person.displayName,
      s.person.kind === "MENTOR" ? "mentor" : "member",
    ]),
  ];
  const file = `otterschedule-${subteam.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-signups.csv`;
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
