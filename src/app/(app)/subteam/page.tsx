import { notFound } from "next/navigation";
import { withPronouns } from "@/lib/people/profile";
import { ActionForm } from "@/components/action-form";
import { buttonVariants, Card, ChipRow, Disclosure, Icon, LinkButton, LinkChip, ListItemLink, TextArea, TextField } from "@/components/m3";
import { MemberTargetsForm, targetsText } from "@/components/member-targets";
import { PageHeader } from "@/components/page-header";
import { CalendarSubscribe } from "@/components/calendar-subscribe";
import { feedLinks } from "@/lib/calendar/subscribe";
import { appUrl } from "@/lib/slack/send";
import { importStarChart, makeSubteamCalendarLink } from "./actions";
import { skillGaps } from "@/lib/rules/skills";
import { skillHolders } from "@/lib/skills/load";
import { formatTime, hasStarted, weekdayList } from "@/lib/dates";
import { loadCoverage } from "@/lib/coverage/load";
import { weekLabel } from "@/lib/coverage/by-week";
import { gapsByWeek, loadHandoffs, shiftLabel } from "@/lib/coverage/handoffs";
import { peopleInView, worthACheckIn } from "@/lib/coverage/workload";
import { limitsText } from "@/lib/coverage/workload-text";
import { targetsOf } from "@/lib/rules/targets";
import { iso, mondayOf } from "@/lib/calendar/weeks";
import { prisma } from "@/lib/db";
import { formatLongDate, parseDateOnly, zonedDate } from "@/lib/dates";
import { canManageSubteam, canViewSomeSubteam, canViewSubteam, isPlanner, ownSubteamIds, seesEverySubteam, type Viewer } from "@/lib/permissions";
import { notSignedUp, type SubteamMember } from "@/lib/rules/subteam-checks";
import { checkWeek, weekOf } from "@/lib/rules/weekly";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * Chase lists for one subteam: names only, never reasons or emails. For the
 * subteam's member lead and assistant lead, its mentors, planners and team leads (who only look). Days
 * without the lead moved to the Coverage tab, and no coverage shows here.
 */
export default async function SubteamPage({ searchParams }: { searchParams: Promise<{ subteam?: string }> }) {
  const viewer = await requireAllowed(canViewSomeSubteam);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const all = await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, memberMin: true, memberGoal: true, memberOptimal: true, memberCap: true } });
  const own = ownSubteamIds(viewer);
  const mine = seesEverySubteam(viewer) ? all : all.filter((s) => own.includes(s.id));
  const requested = (await searchParams).subteam;
  const subteam = requested ? all.find((s) => s.id === requested) : mine[0];
  if (!subteam || !canViewSubteam(viewer, subteam.id)) notFound();

  const targets = targetsOf(subteam);
  const manages = canManageSubteam(viewer, subteam.id);
  const today = zonedDate(new Date(), season.timeZone);
  const fromWeek = iso(mondayOf(parseDateOnly(today < iso(season.startDate) ? iso(season.startDate) : today)));
  const members = await prisma.subteamMembership.findMany({
    where: { subteamId: subteam.id },
    select: { personId: true, isPrimary: true, role: true, person: { select: { displayName: true, pronouns: true, kind: true, active: true, pending: true } } },
    orderBy: { person: { displayName: "asc" } },
  });
  const name = new Map(members.map((m) => [m.personId, withPronouns(m.person.displayName, m.person.pronouns)]));
  const checkMembers: SubteamMember[] = members.map((m) => ({
    personId: m.personId,
    kind: m.person.kind,
    // Someone waiting for approval is not on the team yet.
    active: m.person.active && !m.person.pending,
    isPrimary: m.isPrimary,
    role: m.role,
  }));

  const { ruleShifts, ruleSignups } = await loadCoverage(season.id, season.startDate, season.endDate, season.minMentorsPerShift);
  const missing = notSignedUp(checkMembers, ruleSignups);

  // Members whose primary subteam this is, with an upcoming week that breaks a weekly rule.
  const weeks = [...new Set(ruleShifts.map((s) => weekOf(s.localDate)))].filter((w) => w >= fromWeek).sort();
  const leadRoles = new Set(
    (await prisma.subteamMembership.findMany({
      where: { personId: { in: members.map((m) => m.personId) }, role: { in: ["LEAD", "ASSISTANT_LEAD"] }, subteam: { seasonId: season.id } },
      select: { personId: true },
    })).map((m) => m.personId),
  );
  const notActive = members
    .filter((m) => m.isPrimary && m.person.kind === "MEMBER" && m.person.active && !m.person.pending && !missing.includes(m.personId))
    .map((m) => {
      const failing = weeks
        .map((w) => checkWeek({ id: m.personId, kind: "MEMBER", isLeadOrAssistant: leadRoles.has(m.personId) }, w, ruleShifts, ruleSignups, season))
        .filter((r) => r.warnings.some((x) => x.rule !== "WEEKLY_MAXIMUM"));
      return { personId: m.personId, failing };
    })
    .filter((x) => x.failing.length > 0);

  return (
    <section className="space-y-6">
      <div className="space-y-3">
        <PageHeader title={subteam.name} />
        {mine.length > 1 && (
          <ChipRow label="Subteam" className="-my-2">
            {mine.map((t) => (
              <LinkChip key={t.id} href={`/subteam?subteam=${t.id}`} selected={t.id === subteam.id}>
                {t.name}
              </LinkChip>
            ))}
          </ChipRow>
        )}
        <div className="flex flex-wrap gap-2">
          <LinkButton href={`/coverage?subteam=${subteam.id}`} variant="tonal" icon="fact_check">
            Coverage, shift by shift
          </LinkButton>
          <LinkButton href={`/coverage/workload?subteam=${subteam.id}`} variant="tonal" icon="groups">
            Workload
          </LinkButton>
          <a
            href={`/subteam/export?subteam=${subteam.id}`}
            className={buttonVariants({ variant: "outlined" })}
            data-testid="export-csv"
          >
            <Icon name="download" size={18} />
            Download signups (CSV)
          </a>
        </div>
      </div>

      <Card variant="outlined" className="space-y-3" data-testid="subteam-targets">
        <h2 className="text-title-m text-on-surface">Members per shift</h2>
        <p className="text-body-m text-on-surface" data-testid="targets-summary">
          {targets ? capitalize(targetsText(targets)) : "No targets set."}
        </p>
        <p className="text-body-m text-on-surface-variant">
          Below the minimum, a shift is listed under Member gaps. The goal and optimal show as met on Coverage. At the cap, people are warned before
          signing up; nobody is blocked. Mentors are not counted.
        </p>
        {manages && (
          <Disclosure summary={targets ? "Change the targets" : "Set targets"} icon="edit">
            <MemberTargetsForm subteam={subteam} targets={targets} />
          </Disclosure>
        )}
      </Card>

      <Card variant="outlined" className="space-y-2" data-testid="not-signed-up">
        <h2 className="text-title-m text-on-surface">Not signed up yet ({missing.length})</h2>
        <p className="text-body-m text-on-surface-variant">
          Members of this subteam with no shifts this season (mentors are not listed). Deadline:{" "}
          {season.signupDeadline.toLocaleDateString("en-US", { timeZone: season.timeZone, month: "short", day: "numeric" })}.
        </p>
        {missing.length === 0 ? (
          <p className="flex items-center gap-2 text-body-m text-on-surface">
            <Icon name="check_circle" size={20} className="text-success" />
            Everyone has signed up.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {missing.map((id) => (
              <li key={id} className="inline-flex h-8 items-center gap-1 rounded-shape-sm border border-outline-variant px-3 text-label-l text-on-surface">
                <Icon name="person" size={18} className="text-on-surface-variant" />
                {name.get(id)}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card variant="outlined" className="space-y-2" data-testid="not-active">
        <h2 className="text-title-m text-on-surface">Below the weekly minimum ({notActive.length})</h2>
        <p className="text-body-m text-on-surface-variant">
          Members with an upcoming week under {season.minShiftsPerWeek} shifts ({season.leadMinShiftsPerWeek} for leads)
          {season.requiredWeekdays.length > 0 ? ` or without a ${weekdayList(season.requiredWeekdays)} shift` : ""}.
        </p>
        <ul className="divide-y divide-outline-variant">
          {notActive.map((x) => (
            <li key={x.personId} className="py-2">
              <span className="block text-body-l text-on-surface">{name.get(x.personId)}</span>
              <span className="block text-body-m text-on-surface-variant">
                {x.failing.length} {x.failing.length === 1 ? "week" : "weeks"}, from the week of{" "}
                {formatLongDate(parseDateOnly(x.failing[0].week))}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <HeavyWeeks viewer={viewer} season={season} subteamId={subteam.id} today={today} />

      <HandoffGaps season={season} subteamId={subteam.id} />

      <SkillCoverage canImport={manages} subteamId={subteam.id} seasonId={season.id} ruleShifts={ruleShifts} ruleSignups={ruleSignups} />

      {manages && <SubteamCalendarLink subteamId={subteam.id} />}
    </section>
  );
}

/**
 * People on this subteam with too much ahead: a week over their maximum, or a long run of days.
 * Members; and mentors, for those who may see mentors' workloads (peopleInView).
 */
async function HeavyWeeks({ viewer, season, subteamId, today }: { viewer: Viewer; season: NonNullable<Awaited<ReturnType<typeof getActiveSeason>>>; subteamId: string; today: string }) {
  const limits = limitsText(season, isPlanner(viewer));
  if (!limits) return null;
  const people = (await peopleInView(viewer, season.id)).filter((p) => p.memberships.some((m) => m.subteam.id === subteamId));
  const heavy = await worthACheckIn(season, people, today);
  return (
    <Card variant="outlined" className="space-y-2" data-testid="heavy-weeks">
      <h2 className="text-title-m text-on-surface">Worth a check-in ({heavy.length})</h2>
      <p className="text-body-m text-on-surface-variant">
        Signed up for too much from this week on: {limits}.
      </p>
      {heavy.length > 0 && (
        <ul className="-mx-4 divide-y divide-outline-variant">
          {heavy.map((p) => (
            <ListItemLink key={p.id} href={`/coverage/person/${p.id}`} headline={withPronouns(p.displayName, p.pronouns)} supporting={p.warning} />
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Upcoming shifts where an all-new group of members takes over and nobody can hand the work on. */
async function HandoffGaps({ season, subteamId }: { season: NonNullable<Awaited<ReturnType<typeof getActiveSeason>>>; subteamId: string }) {
  const weeks = gapsByWeek((await loadHandoffs(season, subteamId)).handoffs);
  const total = weeks.reduce((n, w) => n + w.items.length, 0);
  const row = (w: (typeof weeks)[number]) => (
    <ListItemLink
      key={w.monday}
      href={`/coverage/handoffs?week=${w.monday}&subteam=${subteamId}`}
      headline={weekLabel(w.monday)}
      supporting={w.items.map((h) => `${shiftLabel(h.from)} → ${shiftLabel(h.to)}`).join("; ")}
    />
  );
  return (
    <Card variant="outlined" className="space-y-2" data-testid="handoff-gaps">
      <h2 className="text-title-m text-on-surface">Nobody carries over ({total})</h2>
      <p className="text-body-m text-on-surface-variant">
        Upcoming shifts where every member is new since the subteam&apos;s shift before, and the two groups never meet to hand off the work.
      </p>
      {weeks.length > 0 && <ul className="-mx-4 divide-y divide-outline-variant">{weeks.slice(0, 3).map(row)}</ul>}
      {weeks.length > 3 && (
        <Disclosure summary={`${weeks.length - 3} more ${weeks.length === 4 ? "week" : "weeks"}`}>
          <ul className="-mx-4 -my-4 divide-y divide-outline-variant">{weeks.slice(3).map(row)}</ul>
        </Disclosure>
      )}
    </Card>
  );
}

async function SubteamCalendarLink({ subteamId }: { subteamId: string }) {
  const s = await prisma.subteam.findUniqueOrThrow({ where: { id: subteamId }, select: { calendarToken: true } });
  return (
    <Card variant="outlined" className="space-y-3" data-testid="subteam-calendar">
      <h2 className="text-title-m text-on-surface">Subteam calendar link</h2>
      <p className="text-body-m text-on-surface-variant">
        A calendar of this subteam&apos;s shifts with the names of who is coming, for Google Calendar or a phone.
        <strong> Anyone with the link sees those names and schedules</strong>, so keep it among the subteam&apos;s leads
        and mentors. Make a new link if it is shared too widely, or when a lead or mentor leaves the subteam.
      </p>
      {s.calendarToken ? (
        <>
          <CalendarSubscribe links={feedLinks(appUrl(), s.calendarToken)} testId="subteam-calendar-url" />
          <ActionForm
            action={makeSubteamCalendarLink}
            submitLabel="Make a new link"
            submitVariant="outlined"
            submitIcon="refresh"
            confirm={{ title: "Make a new link?", body: "The old link stops working.", confirmLabel: "Make a new link" }}
            testId="subteam-reset-link"
          >
            <input type="hidden" name="subteamId" value={subteamId} />
          </ActionForm>
        </>
      ) : (
        <ActionForm action={makeSubteamCalendarLink} submitLabel="Make the subteam calendar link" submitIcon="link" testId="subteam-make-link">
          <input type="hidden" name="subteamId" value={subteamId} />
        </ActionForm>
      )}
    </Card>
  );
}

async function SkillCoverage({
  canImport,
  subteamId,
  seasonId,
  ruleShifts,
  ruleSignups,
}: {
  /** Star Chart imports change things: not for team leads, who only look. */
  canImport: boolean;
  subteamId: string;
  seasonId: string;
  ruleShifts: Parameters<typeof skillGaps>[0][];
  ruleSignups: Parameters<typeof skillGaps>[1];
}) {
  const s = await prisma.subteam.findUniqueOrThrow({ where: { id: subteamId }, select: { requiredSkills: true } });
  if (s.requiredSkills.length === 0) return null;
  const holders = await skillHolders(seasonId);
  const last = await prisma.qualificationGrant.findFirst({
    where: { seasonId, qualification: { in: s.requiredSkills } },
    orderBy: { importedAt: "desc" },
    select: { importedAt: true, importedBy: { select: { displayName: true } } },
  });
  const shifts = await prisma.shift.findMany({
    where: { id: { in: ruleShifts.map((r) => r.id) }, status: "OPEN" },
    select: { id: true, name: true, localDate: true, startLocal: true, startsAt: true },
    orderBy: { startsAt: "asc" },
  });
  const byId = new Map(ruleShifts.map((r) => [r.id, r]));
  const gaps = shifts
    .filter((sh) => !hasStarted(sh.startsAt))
    .map((sh) => ({ sh, missing: skillGaps(byId.get(sh.id)!, ruleSignups, s.requiredSkills, holders) }))
    .filter((g) => g.missing.length > 0);

  return (
    <Card variant="outlined" className="space-y-3" data-testid="skill-coverage">
      <h2 className="text-title-m text-on-surface">Machine skills ({gaps.length} upcoming shifts with a gap)</h2>
      <p className="text-body-m text-on-surface-variant">
        A gap is a required skill ({s.requiredSkills.join(", ")}) that nobody signed up for the shift holds, from the
        latest Star Chart.{" "}
        {last
          ? `Star Chart imported ${last.importedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}${last.importedBy ? ` by ${last.importedBy.displayName}` : ""}.`
          : "No Star Chart imported yet."}
      </p>
      {gaps.length > 0 && (
        <Disclosure summary="Show the shifts" icon="warning">
          <ul className="space-y-2 text-body-m" data-testid="skill-gaps">
            {gaps.map(({ sh, missing }) => (
              <li key={sh.id}>
                <span className="text-on-surface">
                  {formatLongDate(sh.localDate)}, {formatTime(sh.startLocal)} · {sh.name}
                </span>
                <span className="text-on-warning-container">: no {missing.join(", ")}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      {canImport && (
        <ActionForm
          action={importStarChart}
          submitLabel="Import Star Chart CSV"
          submitVariant="tonal"
          submitIcon="upload"
          testId="star-chart-import"
          confirm={{
            title: "Replace the Star Chart sign-offs?",
            body: "This replaces the current Star Chart sign-offs with the file's.",
            confirmLabel: "Import",
          }}
        >
          <input type="hidden" name="subteamId" value={subteamId} />
          <TextField label="Star Chart CSV file" name="file" type="file" accept=".csv,text/csv" />
          <TextArea
            label="Or paste the CSV"
            name="csv"
            rows={3}
            className="[&_textarea]:font-mono"
            supportingText={`Header row: email,${s.requiredSkills.join(",")}`}
          />
        </ActionForm>
      )}
    </Card>
  );
}
