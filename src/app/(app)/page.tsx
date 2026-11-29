import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatDateOnly, formatLongDate, formatTime, parseDateOnly, zonedDate } from "@/lib/dates";
import { nextSevenDays, roleLine } from "@/lib/home";
import { canHaveParentLink, canSignUp } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireViewer } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Home: greeting, role line, subteams, the
 * person's next 7 days, and for members the parent calendar link. The same for everyone,
 * planners, leads and meal coordinators included; the tab bar does the navigation.
 */
export default async function HomePage() {
  const viewer = await requireViewer();
  const firstName = viewer.displayName.split(" ")[0];
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Hi, {firstName}</h1>
        <p className="text-muted-foreground" data-testid="role-line">
          {roleLine(viewer)}
        </p>
      </div>

      {viewer.memberships.length > 0 && (
        <div>
          <h2 className="mb-2 font-medium">Your subteams</h2>
          <ul className="divide-y divide-border rounded-md border border-border" data-testid="subteams">
            {[...viewer.memberships]
              .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.subteam.name.localeCompare(b.subteam.name))
              .map((m) => (
                <li key={m.subteam.id} className="px-3 py-2">
                  {m.subteam.name}
                </li>
              ))}
          </ul>
        </div>
      )}

      {canSignUp(viewer) && <NextSevenDays personId={viewer.id} />}

      {canHaveParentLink(viewer) && (
        <Link
          href="/my-shifts/calendar-link"
          className="block rounded-md border border-border px-3 py-2 hover:bg-muted"
          data-testid="parent-calendar-link"
        >
          <span className="block font-medium">Calendar link for parents</span>
          <span className="block text-sm text-muted-foreground">A private link to your shifts for Google Calendar or a phone.</span>
        </Link>
      )}
    </section>
  );
}

async function NextSevenDays({ personId }: { personId: string }) {
  const season = await getActiveSeason();
  if (!season) return null;
  const today = zonedDate(new Date(), season.timeZone);
  const signups = await prisma.signup.findMany({
    where: {
      personId,
      status: { in: ["PLANNED", "ATTENDED"] },
      shift: { seasonId: season.id, type: "WORK_SHIFT", localDate: { gte: parseDateOnly(today) } },
    },
    select: {
      id: true,
      reason: true,
      subteam: { select: { name: true } },
      shift: { select: { localDate: true, startLocal: true, endLocal: true, startsAt: true, status: true } },
    },
  });
  const rows = signups.map((s) => ({ ...s, localDate: formatDateOnly(s.shift.localDate), startsAt: s.shift.startsAt }));
  const { week } = nextSevenDays(rows, today);
  // "Next:" never points at a cancelled shift.
  const next = week.length ? null : nextSevenDays(rows.filter((r) => r.shift.status === "OPEN"), today).next;
  const anyThisSeason =
    rows.length > 0 ||
    (await prisma.signup.count({ where: { personId, status: { in: ["PLANNED", "ATTENDED"] }, shift: { seasonId: season.id } } })) > 0;
  const deadline = season.signupDeadline.toLocaleDateString("en-US", {
    timeZone: season.timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const signUpButton = (
    <Link
      href="/my-shifts"
      className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      data-testid="home-sign-up"
    >
      Sign up
    </Link>
  );

  return (
    <div data-testid="next-7-days">
      <h2 className="mb-2 font-medium">Next 7 days</h2>
      {week.length > 0 ? (
        <ul className="divide-y divide-border rounded-md border border-border">
          {week.map((s) => (
            <li key={s.id} className="flex items-start justify-between gap-2 px-3 py-2" data-testid="home-shift">
              <span>
                <span className="block font-medium">{formatLongDate(s.shift.localDate).replace(/, \d{4}$/, "")}</span>
                <span className="block text-sm text-muted-foreground">
                  {formatTime(s.shift.startLocal)}–{formatTime(s.shift.endLocal)} · {s.subteam.name}
                </span>
              </span>
              <span className="shrink-0 text-right text-sm">
                {s.shift.status === "CANCELLED" && <span className="block font-medium text-danger">Cancelled</span>}
                {s.reason === "LATE" && <span className="block text-muted-foreground">Running late</span>}
              </span>
            </li>
          ))}
        </ul>
      ) : anyThisSeason ? (
        <div className="space-y-2" data-testid="home-nothing-this-week">
          <p>Nothing in the next 7 days.</p>
          {next && (
            <p className="text-sm text-muted-foreground" data-testid="home-next">
              Next: {formatLongDate(next.shift.localDate).replace(/, \d{4}$/, "")}, {formatTime(next.shift.startLocal)},{" "}
              {next.subteam.name}
            </p>
          )}
          {signUpButton}
        </div>
      ) : (
        <div className="space-y-2" data-testid="home-not-signed-up">
          <p>You haven&apos;t signed up for the season yet.</p>
          <p className="text-sm text-muted-foreground">Signup deadline: {deadline}.</p>
          {signUpButton}
        </div>
      )}
    </div>
  );
}
