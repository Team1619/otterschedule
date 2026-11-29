import { Card, CardLink, Icon, LinkButton } from "@/components/m3";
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
    <section className="space-y-8">
      <div className="space-y-1 pt-2">
        <h1 className="text-headline-m text-on-surface">Hi, {firstName}</h1>
        <p className="text-body-l text-on-surface-variant" data-testid="role-line">
          {roleLine(viewer)}
        </p>
      </div>

      {viewer.memberships.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-title-m text-on-surface">Your subteams</h2>
          <ul className="flex flex-wrap gap-2" data-testid="subteams">
            {[...viewer.memberships]
              .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.subteam.name.localeCompare(b.subteam.name))
              .map((m) => (
                <li
                  key={m.subteam.id}
                  className="inline-flex h-8 items-center gap-2 rounded-shape-sm bg-secondary-container px-3 text-label-l text-on-secondary-container"
                >
                  <Icon name="groups" size={18} />
                  {m.subteam.name}
                </li>
              ))}
          </ul>
        </div>
      )}

      {canSignUp(viewer) && <NextSevenDays personId={viewer.id} />}

      {canHaveParentLink(viewer) && (
        <CardLink href="/my-shifts/calendar-link" variant="outlined" className="flex items-center gap-4" data-testid="parent-calendar-link">
          <Icon name="calendar_month" className="text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block text-title-s text-on-surface">Calendar link for parents</span>
            <span className="block text-body-m text-on-surface-variant">
              A private link to your shifts for Google Calendar or a phone.
            </span>
          </span>
          <Icon name="chevron_right" className="text-on-surface-variant" />
        </CardLink>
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
      shift: { seasonId: season.id, localDate: { gte: parseDateOnly(today) } },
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
    <LinkButton href="/my-shifts" icon="event_available" data-testid="home-sign-up">
      Sign up
    </LinkButton>
  );

  return (
    <div className="space-y-2" data-testid="next-7-days">
      <h2 className="text-title-m text-on-surface">Next 7 days</h2>
      {week.length > 0 ? (
        <Card variant="outlined" className="p-0">
          <ul className="divide-y divide-outline-variant">
            {week.map((s) => (
              <li key={s.id} className="flex items-center gap-4 px-4 py-3" data-testid="home-shift">
                <span className="min-w-0 flex-1">
                  <span className="block text-title-s text-on-surface">
                    {formatLongDate(s.shift.localDate).replace(/, \d{4}$/, "")}
                  </span>
                  <span className="block text-body-m text-on-surface-variant">
                    <time data-numeric>
                      {formatTime(s.shift.startLocal)}–{formatTime(s.shift.endLocal)}
                    </time>{" "}
                    · {s.subteam.name}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 text-label-m">
                  {s.shift.status === "CANCELLED" && (
                    <span className="rounded-shape-sm bg-error-container px-2 py-0.5 text-on-error-container">Cancelled</span>
                  )}
                  {s.reason === "LATE" && (
                    <span className="inline-flex items-center gap-1 text-on-surface-variant">
                      <Icon name="directions_run" size={18} />
                      Running late
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : anyThisSeason ? (
        <Card variant="filled" className="space-y-3" data-testid="home-nothing-this-week">
          <p className="text-body-l text-on-surface">Nothing in the next 7 days.</p>
          {next && (
            <p className="text-body-m text-on-surface-variant" data-testid="home-next">
              Next: {formatLongDate(next.shift.localDate).replace(/, \d{4}$/, "")}, {formatTime(next.shift.startLocal)},{" "}
              {next.subteam.name}
            </p>
          )}
          {signUpButton}
        </Card>
      ) : (
        <Card variant="filled" className="space-y-3" data-testid="home-not-signed-up">
          <p className="text-title-m text-on-surface">You haven&apos;t signed up for the season yet.</p>
          <p className="text-body-m text-on-surface-variant">Signup deadline: {deadline}.</p>
          {signUpButton}
        </Card>
      )}
    </div>
  );
}
