import Link from "next/link";
import { ShiftSignUp } from "@/components/shift-sign-up";
import { quickSignUps, type ShiftSignUpProps } from "@/lib/signups/quick";
import { runningLate } from "@/app/(app)/my-shifts/actions";
import { ActionForm } from "@/components/action-form";
import { Card, EmptyState, Icon, type IconName, LinkButton, MentorSeats } from "@/components/m3";
import { computeChanges } from "@/lib/calendar/apply";
import { changeCount } from "@/lib/calendar/generate";
import { loadCoverage } from "@/lib/coverage/load";
import { peopleInView, worthACheckIn } from "@/lib/coverage/workload";
import { prisma } from "@/lib/db";
import { formatDateOnly, formatLongDate, formatTime, parseDateOnly, zonedDate } from "@/lib/dates";
import { dayWord, mondayOfDate, seasonLine, weekOfLabel, weekStrip } from "@/lib/home";
import { KIND_WORD, LEAD_WORD } from "@/lib/people/profile";
import { canHaveCalendarLink, canSeeMentorFlag, canSignUp, canViewMeals, canViewWorkload, isAdmin, isPlanner, ownSubteamIds, seesEverySubteam, type Viewer } from "@/lib/permissions";
import { mealCounts, type Meal } from "@/lib/rules/meals";
import { checkWeek } from "@/lib/rules/weekly";
import { getActiveSeason } from "@/lib/season";
import { requireViewer } from "@/lib/session";
import { cn } from "@/lib/utils";
import { afterDeadline, repeatOpen } from "@/lib/signups/service";

export const dynamic = "force-dynamic";

type Season = NonNullable<Awaited<ReturnType<typeof getActiveSeason>>>;

const plusDays = (d: string, n: number) => formatDateOnly(new Date(parseDateOnly(d).getTime() + n * 86_400_000));
const MEAL_WORD: Record<Meal, string> = { LUNCH: "Lunch", DINNER: "Dinner" };

/**
 * Home: what is next for this person, and what needs them. Someone who signs up sees their
 * next shift and this week; every role sees, under "Needs attention", only what it already
 * sees elsewhere (mentor gaps, subteams' missing signups, requests, calendar changes, meals).
 */
export default async function HomePage() {
  const viewer = await requireViewer();
  const season = await getActiveSeason();
  const today = season ? zonedDate(new Date(), season.timeZone) : formatDateOnly(new Date());
  const firstName = viewer.displayName.split(" ")[0];
  const signs = canSignUp(viewer);

  return (
    <section className="space-y-6 pt-2">
      <header className="space-y-1">
        <h1 className="text-headline-m text-on-surface">Hi, {firstName}</h1>
        <p className="text-body-l text-on-surface-variant" data-testid="season-line">
          {formatLongDate(parseDateOnly(today)).replace(/, \d{4}$/, "")}
          {season &&
            ` · ${seasonLine({
              today,
              start: formatDateOnly(season.startDate),
              end: formatDateOnly(season.endDate),
              signupDeadline: zonedDate(season.signupDeadline, season.timeZone),
            })}`}
        </p>
      </header>

      {!season ? (
        <EmptyState icon="calendar_month" title="No season yet">
          A planner sets up the season; your shifts appear here then.
        </EmptyState>
      ) : (
        // Phones: next shift, what needs them, the week, then the rest. From 840px: personal on
        // the left, what needs them and the rest on the right.
        <div className="grid items-start gap-6 expanded:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] expanded:[grid-template-areas:'next_att'_'week_att'_'week_more']">
          {signs && (
            <div className="expanded:[grid-area:next]">
              <UpNext viewer={viewer} season={season} today={today} />
            </div>
          )}
          <div className={signs ? "expanded:[grid-area:att]" : "expanded:col-span-2"}>
            <NeedsAttention viewer={viewer} season={season} today={today} />
          </div>
          {signs && (
            <div className="expanded:[grid-area:week]">
              <ThisWeek viewer={viewer} season={season} today={today} />
            </div>
          )}
          <div className={cn("space-y-6", signs ? "expanded:[grid-area:more]" : "expanded:col-span-2")}>
            {viewer.isMealCoordinator && canViewMeals(viewer) && <NextMeals season={season} today={today} />}
            {canHaveCalendarLink(viewer) && (
              <Link
                href="/my-shifts/calendar-link"
                className="state-layer focus-ring flex items-center gap-3 rounded-shape-md px-2 py-2 text-body-l text-on-surface"
                data-testid="my-calendar-link"
              >
                <Icon name="calendar_month" className="text-primary" />
                <span className="min-w-0 flex-1">
                  My calendar
                  <span className="block text-body-m text-on-surface-variant">
                    {viewer.kind === "MEMBER"
                      ? "Your shifts in Google Calendar or your phone, and your parents' too"
                      : "Your shifts in Google Calendar or your phone"}
                  </span>
                </span>
                <Icon name="chevron_right" className="text-on-surface-variant" />
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** The person's next shift, large, with what they most often need to do about it. */
async function UpNext({ viewer, season, today }: { viewer: Viewer; season: Season; today: string }) {
  const next = await prisma.signup.findFirst({
    where: { personId: viewer.id, status: { in: ["PLANNED", "ATTENDED"] }, shift: { seasonId: season.id, status: "OPEN", endsAt: { gt: new Date() } } },
    orderBy: { shift: { startsAt: "asc" } },
    select: {
      id: true,
      reason: true,
      subteamId: true,
      subteam: { select: { name: true } },
      shift: { select: { id: true, name: true, localDate: true, startLocal: true, endLocal: true, startsAt: true, meals: true } },
    },
  });
  const deadline = season.signupDeadline.toLocaleDateString("en-US", { timeZone: season.timeZone, weekday: "short", month: "short", day: "numeric" });

  if (!next) {
    const any = await prisma.signup.count({ where: { personId: viewer.id, status: { in: ["PLANNED", "ATTENDED"] }, shift: { seasonId: season.id } } });
    const now = new Date();
    const repeat = await repeatOpen(season, now);
    const deadlineLine = afterDeadline(season, now) ? `The signup deadline was ${deadline}, but you can still add shifts.` : `Signup deadline: ${deadline}.`;
    return (
      <Card variant="filled" className="space-y-3 p-5" data-testid={any ? "home-nothing-ahead" : "home-not-signed-up"}>
        <h2 className="text-title-l text-on-surface">{any ? "No more shifts ahead" : "You haven't signed up for the season yet"}</h2>
        <p className="text-body-m text-on-surface-variant">
          {any ? "Add more on Sign up." : `${deadlineLine}${repeat ? " Repeat weekly fills the whole season in one go." : ""}`}
        </p>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/my-shifts" icon="event_available" data-testid="home-sign-up">
            Sign up
          </LinkButton>
          {!any && repeat && (
            <LinkButton href="/my-shifts/repeat" variant="tonal" icon="repeat">
              Repeat weekly
            </LinkButton>
          )}
        </div>
      </Card>
    );
  }

  const date = formatDateOnly(next.shift.localDate);
  const showSeats = canSeeMentorFlag(viewer);
  const [mentors, sameSubteam] = await Promise.all([
    showSeats
      ? prisma.signup.count({ where: { shiftId: next.shift.id, status: { in: ["PLANNED", "ATTENDED"] }, person: { kind: "MENTOR", active: true } } })
      : Promise.resolve(0),
    prisma.signup.count({
      where: { shiftId: next.shift.id, subteamId: next.subteamId, status: { in: ["PLANNED", "ATTENDED"] }, person: { kind: viewer.kind === "MENTOR" ? "MENTOR" : "MEMBER", active: true } },
    }),
  ]);
  const unit = viewer.kind === "MENTOR" ? "mentor" : "member";
  const isToday = date === today;

  return (
    <div className="space-y-2">
      <h2 className="text-title-m text-on-surface">Up next</h2>
      <Card variant="filled" className="space-y-4 bg-secondary-container p-5 text-on-secondary-container" data-testid="home-next-shift">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="text-title-s" data-testid="home-next-day">
              {dayWord(date, today)}
            </p>
            <p className="text-headline-s">
              <time data-numeric>
                {formatTime(next.shift.startLocal)}–{formatTime(next.shift.endLocal)}
              </time>
            </p>
            <p className="text-body-l">
              {next.subteam.name} · {next.shift.name}
              {next.shift.meals.length ? ` · ${next.shift.meals.map((m) => MEAL_WORD[m].toLowerCase()).join(" and ")} served` : ""}
            </p>
          </div>
          {showSeats && <MentorSeats mentors={mentors} min={season.minMentorsPerShift} testId="home-next-seats" />}
        </div>
        <p className="text-body-m" data-testid="home-next-count">
          {sameSubteam} {next.subteam.name} {sameSubteam === 1 ? unit : `${unit}s`} signed up, you included
        </p>
        {next.reason === "LATE" && (
          <p className="flex items-center gap-2 text-body-m">
            <Icon name="directions_run" size={20} />
            You said you&apos;re running late.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {isToday && next.reason !== "LATE" && (
            <ActionForm action={runningLate} submitLabel="I'm running late" submitVariant="tonal" submitIcon="directions_run" className="space-y-0">
              <input type="hidden" name="signupId" value={next.id} />
            </ActionForm>
          )}
          {/* On-container, not primary: primary sits too close to the container's own color. */}
          <LinkButton href={`/my-shifts?week=${mondayOfDate(date)}`} variant="text" icon="edit" className="text-on-secondary-container">
            Change or drop
          </LinkButton>
        </div>
      </Card>
    </div>
  );
}

/** Monday to Sunday: which days they come in, and how the week stands against their weekly rules. */
async function ThisWeek({ viewer, season, today }: { viewer: Viewer; season: Season; today: string }) {
  const start = formatDateOnly(season.startDate);
  const end = formatDateOnly(season.endDate);
  if (today < start || today > end) return <SeasonSoFar viewer={viewer} season={season} today={today} />;
  const monday = mondayOfDate(today);
  const { shifts, ruleShifts, ruleSignups } = await loadCoverage(season.id, parseDateOnly(monday), parseDateOnly(plusDays(monday, 6)), season.minMentorsPerShift);
  const mine = ruleSignups.filter((s) => s.personId === viewer.id && (s.status === "PLANNED" || s.status === "ATTENDED"));
  const mineDates = mine.map((s) => ({ localDate: ruleShifts.find((r) => r.id === s.shiftId)!.localDate }));
  const strip = weekStrip(
    today,
    shifts.map((s) => ({ localDate: formatDateOnly(s.localDate), open: s.status === "OPEN" })),
    mineDates,
  );
  const summary = checkWeek(
    {
      id: viewer.id,
      kind: viewer.kind,
      isLeadOrAssistant: viewer.kind === "MEMBER" && viewer.memberships.some((m) => m.role === "LEAD" || m.role === "ASSISTANT_LEAD"),
    },
    monday,
    ruleShifts,
    ruleSignups.map((s) => ({ ...s, personKind: s.personKind })),
    season,
  );
  const ok = summary.checked && summary.warnings.length === 0;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-title-m text-on-surface">This week</h2>
        <Link href={`/my-shifts?week=${monday}`} className="focus-ring rounded-shape-sm text-label-l text-primary">
          Open in Sign up
        </Link>
      </div>
      <Card variant="outlined" className="space-y-4 p-4" data-testid="home-week">
        <ol className="grid grid-cols-7 gap-1" aria-label="This week">
          {strip.map((d) => (
            <li
              key={d.date}
              className={cn(
                "flex flex-col items-center gap-1 rounded-shape-md py-2",
                d.mine > 0 ? "bg-secondary-container text-on-secondary-container" : "text-on-surface-variant",
                d.isToday && "outline-2 -outline-offset-2 outline-primary",
              )}
              aria-label={`${formatLongDate(parseDateOnly(d.date)).replace(/, \d{4}$/, "")}${d.isToday ? ", today" : ""}: ${
                d.mine ? `signed up for ${d.mine}` : d.shifts ? `${d.shifts} ${d.shifts === 1 ? "shift" : "shifts"}, not signed up` : "no shifts"
              }`}
            >
              <span className="text-label-m" aria-hidden>
                {d.letter}
              </span>
              <span className={cn("text-title-m", !d.shifts && !d.mine && "opacity-60")} data-numeric aria-hidden>
                {d.dayOfMonth}
              </span>
              <span aria-hidden className="flex h-2 items-center gap-0.5">
                {d.mine > 0
                  ? Array.from({ length: Math.min(d.mine, 3) }, (_, i) => <span key={i} className="size-1.5 rounded-shape-full bg-primary" />)
                  : d.shifts > 0 && <span className="size-1.5 rounded-shape-full border border-outline" />}
              </span>
            </li>
          ))}
        </ol>
        <p className={cn("flex items-start gap-2 text-body-m", ok ? "text-on-surface" : "text-on-surface-variant")} data-testid="home-week-status">
          <Icon name={ok ? "check_circle" : summary.warnings.length ? "warning" : "info"} size={20} className={cn("mt-px shrink-0", ok ? "text-success" : summary.warnings.length ? "text-warning" : "")} />
          <span>
            {summary.planned} {summary.planned === 1 ? "shift" : "shifts"} this week
            {ok ? ", and that meets your weekly minimum." : [".", ...summary.warnings.map((w) => w.message)].join(" ")}
          </span>
        </p>
      </Card>
    </div>
  );
}

/**
 * Before or after the season: how many shifts they have and, for members, which weeks fall
 * short of their weekly rules, instead of a week of nothing.
 */
async function SeasonSoFar({ viewer, season, today }: { viewer: Viewer; season: Season; today: string }) {
  const start = formatDateOnly(season.startDate);
  const { ruleShifts, ruleSignups } = await loadCoverage(season.id, season.startDate, season.endDate, season.minMentorsPerShift);
  const count = ruleSignups.filter(
    (s) => s.personId === viewer.id && (s.status === "PLANNED" || s.status === "ATTENDED") && ruleShifts.find((r) => r.id === s.shiftId)?.status === "OPEN",
  ).length;
  const person = {
    id: viewer.id,
    kind: viewer.kind,
    isLeadOrAssistant: viewer.kind === "MEMBER" && viewer.memberships.some((m) => m.role === "LEAD" || m.role === "ASSISTANT_LEAD"),
  };
  const upcoming = [...new Set(ruleShifts.map((r) => mondayOfDate(r.localDate)))].filter((w) => plusDays(w, 6) >= (today > start ? today : start)).sort();
  // Short of a weekly minimum or a required weekday; going over the maximum is only a note on Sign up.
  const short = viewer.kind === "MEMBER" && count > 0
    ? upcoming.filter((w) => checkWeek(person, w, ruleShifts, ruleSignups, season).warnings.some((x) => x.rule !== "WEEKLY_MAXIMUM"))
    : [];

  return (
    <div className="space-y-2">
      <h2 className="text-title-m text-on-surface">{season.name}</h2>
      <Card variant="outlined" className="space-y-3 p-4" data-testid="home-season">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 text-body-l text-on-surface">
            You&apos;re signed up for <span data-numeric>{count}</span> {count === 1 ? "shift" : "shifts"} this season.
          </p>
          <LinkButton href="/my-shifts" variant="tonal" icon="event_available">
            Sign up
          </LinkButton>
        </div>
        {viewer.kind === "MEMBER" && count > 0 && (
          <p className="flex items-start gap-2 text-body-m text-on-surface-variant" data-testid="home-season-weeks">
            <Icon name={short.length ? "warning" : "check_circle"} size={20} className={cn("mt-px shrink-0", short.length ? "text-warning" : "text-success")} />
            {short.length === 0 ? (
              <span className="text-on-surface">Every week meets your weekly minimum.</span>
            ) : (
              <span>
                {short.length} {short.length === 1 ? "week falls" : "weeks fall"} short of your weekly minimum, starting with{" "}
                <Link href={`/my-shifts?week=${short[0]}`} className="focus-ring rounded-shape-xs text-primary underline underline-offset-2">
                  {weekOfLabel(short[0])}
                </Link>
                .
              </span>
            )}
          </p>
        )}
      </Card>
    </div>
  );
}

interface Attention {
  key: string;
  icon: IconName;
  text: string;
  href: string;
  tone?: "error" | "warning";
  seats?: { mentors: number; min: number };
  /** A mentor's one-tap sign-up for a shift short of mentors. */
  signUp?: ShiftSignUpProps;
}

/** What needs this person, from what their roles already see elsewhere. Nothing at all says so. */
async function NeedsAttention({ viewer, season, today }: { viewer: Viewer; season: Season; today: string }) {
  const items: Attention[] = [];
  const planner = isPlanner(viewer);
  const start = formatDateOnly(season.startDate);
  const from = today > start ? today : start;

  // Their own role request, if one is waiting.
  const me = await prisma.person.findUnique({
    where: { id: viewer.id },
    select: { requestedKind: true, memberships: { where: { requestedRole: { not: null } }, select: { requestedRole: true, subteam: { select: { name: true } } } } },
  });
  if (me?.requestedKind) items.push({ key: "my-kind", icon: "schedule", text: `Your request to be a ${KIND_WORD[me.requestedKind].toLowerCase()} is with the planners`, href: "/settings" });
  for (const m of me?.memberships ?? []) {
    items.push({ key: `my-lead-${m.subteam.name}`, icon: "schedule", text: `Your request (${LEAD_WORD[m.requestedRole!].toLowerCase()}, ${m.subteam.name}) is with the planners`, href: "/settings" });
  }

  if (planner) {
    const [requests, changes] = await Promise.all([
      prisma.person.count({
        where: {
          active: true,
          OR: [{ pending: true }, { requestedKind: { not: null } }, { memberships: { some: { requestedRole: { not: null }, subteam: { seasonId: season.id } } } }],
        },
      }),
      computeChanges(prisma, season.id).then(changeCount),
    ]);
    if (requests) items.push({ key: "requests", icon: "person_add", text: `${requests} ${requests === 1 ? "request" : "requests"} waiting: new people and role changes`, href: "/planner/requests", tone: "warning" });
    if (changes) items.push({ key: "changes", icon: "event_busy", text: `${changes} calendar ${changes === 1 ? "change" : "changes"} not applied yet`, href: "/planner/calendar-changes", tone: "warning" });
  }

  if (canSeeMentorFlag(viewer)) {
    // Before the season, look from its first day; the soonest three are named, the rest counted.
    const { shifts, coverage } = await loadCoverage(season.id, parseDateOnly(from), season.endDate, season.minMentorsPerShift);
    const short = shifts.filter((s) => s.status === "OPEN" && s.endsAt > new Date() && coverage.get(s.id)?.shortOfMentors);
    const offerFor = viewer.kind === "MENTOR" && canSignUp(viewer) ? await quickSignUps(viewer.id, season.id, short.slice(0, 3)) : null;
    for (const s of short.slice(0, 3)) {
      const c = coverage.get(s.id)!;
      const offer = offerFor?.(s);
      items.push({
        signUp: offer && !offer.signedUp ? offer : undefined,
        key: `short-${s.id}`,
        icon: "warning",
        text: `${dayWord(formatDateOnly(s.localDate), today)}, ${formatTime(s.startLocal)}: ${s.name}`,
        href: `/coverage/shift/${s.id}`,
        tone: "error",
        seats: { mentors: c.mentors, min: season.minMentorsPerShift },
      });
    }
    if (short.length > 3) {
      items.push({ key: "short-more", icon: "fact_check", text: `${short.length - 3} more upcoming shifts short of mentors`, href: "/coverage#mentor-gaps", tone: "error" });
    }
  }

  // Subteams they lead or mentor: members who have not signed up at all. Planners see it on My subteam.
  if (!planner) {
    const ids = ownSubteamIds(viewer);
    for (const id of ids) {
      const missing = await prisma.person.count({
        where: {
          kind: "MEMBER",
          active: true,
          pending: false,
          memberships: { some: { subteamId: id } },
          signups: { none: { status: { in: ["PLANNED", "ATTENDED"] }, shift: { seasonId: season.id } } },
        },
      });
      const name = viewer.memberships.find((m) => m.subteam.id === id)?.subteam.name ?? "";
      if (missing) items.push({ key: `missing-${id}`, icon: "groups", text: `${missing} on ${name} ${missing === 1 ? "hasn't" : "haven't"} signed up`, href: `/subteam?subteam=${id}`, tone: "warning" });
    }
  }

  // Who is signed up for too much from this week on: planners and team leads see one line for
  // everyone they may see, others one for each subteam they lead or mentor. Never themselves.
  if (canViewWorkload(viewer)) {
    const heavy = (await worthACheckIn(season, await peopleInView(viewer, season.id), today)).filter((p) => p.id !== viewer.id);
    const line = (n: number, where: string, subteam: string) =>
      n && items.push({ key: `heavy-${subteam}`, icon: "warning", text: `${n} ${n === 1 ? "person" : "people"}${where} signed up for a lot: worth a check-in`, href: `/coverage/workload?subteam=${subteam}`, tone: "warning" });
    if (seesEverySubteam(viewer)) line(heavy.length, "", "all");
    else {
      for (const m of viewer.memberships.filter((x) => ownSubteamIds(viewer).includes(x.subteam.id))) {
        line(heavy.filter((p) => p.memberships.some((x) => x.subteam.id === m.subteam.id)).length, ` on ${m.subteam.name}`, m.subteam.id);
      }
    }
  }

  const relevant = planner || canSeeMentorFlag(viewer) || ownSubteamIds(viewer).length > 0 || items.length > 0 || isAdmin(viewer);
  if (!relevant) return null;

  return (
    <div className="space-y-2">
      <h2 className="text-title-m text-on-surface">Needs attention</h2>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 rounded-shape-md bg-surface-container-low px-4 py-3 text-body-m text-on-surface-variant" data-testid="home-all-clear">
          <Icon name="check_circle" size={20} className="text-success" />
          Nothing needs you right now.
        </p>
      ) : (
        <Card variant="outlined" className="p-0">
          {/* Sign up sits beside the shift when the card is wide enough, under it otherwise: by
              the card's own width, as Home puts this list in a narrow column on wide screens. */}
          <ul className="@container divide-y divide-outline-variant" data-testid="home-attention">
            {items.map((i) => (
              <li key={i.key} className="flex flex-col @md:flex-row @md:items-center">
                <Link
                  href={i.href}
                  className="state-layer focus-ring flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2"
                  data-testid={`attention-${i.key}`}
                >
                  <Icon
                    name={i.icon}
                    className={cn("shrink-0", i.tone === "error" ? "text-error" : i.tone === "warning" ? "text-warning" : "text-on-surface-variant")}
                  />
                  <span className="min-w-0 flex-1 text-body-l text-on-surface">{i.text}</span>
                  {i.seats && <MentorSeats mentors={i.seats.mentors} min={i.seats.min} variant="compact" testId="attention-seats" />}
                  {!i.signUp && <Icon name="chevron_right" className="shrink-0 text-on-surface-variant" />}
                </Link>
                {i.signUp && <ShiftSignUp {...i.signUp} className="px-4 pb-3 @md:pb-0" />}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/** The next few meals' headcounts, for the meal coordinator. Counts only. */
async function NextMeals({ season, today }: { season: Season; today: string }) {
  const start = formatDateOnly(season.startDate);
  const from = today > start ? today : start;
  const until = formatDateOnly(season.endDate);
  const shifts = await prisma.shift.findMany({
    where: { seasonId: season.id, localDate: { gte: parseDateOnly(from), lte: parseDateOnly(until) }, meals: { isEmpty: false } },
    select: { id: true, localDate: true, status: true, meals: true },
  });
  const { ruleSignups } = await loadCoverage(season.id, parseDateOnly(from), parseDateOnly(until), season.minMentorsPerShift);
  const counts = mealCounts(
    shifts.map((s) => ({ id: s.id, localDate: formatDateOnly(s.localDate), status: s.status, meals: s.meals })),
    ruleSignups,
  );
  const providers = await prisma.mealProvider.findMany({
    where: { seasonId: season.id, date: { gte: parseDateOnly(from), lte: parseDateOnly(until) } },
    select: { date: true, meal: true, provider: true },
  });
  const rows = [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([date, byMeal]) =>
      (["LUNCH", "DINNER"] as Meal[]).filter((m) => byMeal[m]).map((m) => ({ date, meal: m, total: byMeal[m]!.total })),
    )
    .slice(0, 4);

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-title-m text-on-surface">Next meals</h2>
        <Link href="/meals" className="focus-ring rounded-shape-sm text-label-l text-primary">
          All meals
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-shape-md bg-surface-container-low px-4 py-3 text-body-m text-on-surface-variant">No more meals this season.</p>
      ) : (
        <Card variant="outlined" className="p-0">
          <ul className="divide-y divide-outline-variant" data-testid="home-meals">
            {rows.map((r) => {
              const by = providers.find((p) => formatDateOnly(p.date) === r.date && p.meal === r.meal)?.provider;
              return (
                <li key={`${r.date}-${r.meal}`} className="flex min-h-14 items-center gap-3 px-4 py-2">
                  <Icon name="restaurant" className="shrink-0 text-on-surface-variant" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-l text-on-surface">
                      {dayWord(r.date, today)} · {MEAL_WORD[r.meal]}
                    </span>
                    <span className="block text-body-m text-on-surface-variant">{by ? `Provided by ${by}` : "Nobody providing it yet"}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-title-l text-on-surface" data-numeric>
                      {r.total}
                    </span>
                    <span className="block text-label-s text-on-surface-variant">people</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
