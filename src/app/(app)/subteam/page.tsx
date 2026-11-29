import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, inputClass } from "@/components/action-form";
import { CopyField } from "@/components/copy-field";
import { importStarChart, makeSubteamCalendarLink } from "./actions";
import { skillGaps } from "@/lib/rules/skills";
import { skillHolders } from "@/lib/skills/load";
import { formatTime, hasStarted, weekdayList } from "@/lib/dates";
import { loadCoverage } from "@/lib/coverage/load";
import { iso, mondayOf } from "@/lib/calendar/weeks";
import { prisma } from "@/lib/db";
import { formatLongDate, parseDateOnly, zonedDate } from "@/lib/dates";
import { canViewSomeSubteam, canViewSubteam, isPlanner, viewableSubteamIds } from "@/lib/permissions";
import { notSignedUp, type SubteamMember } from "@/lib/rules/subteam-checks";
import { checkWeek, weekOf } from "@/lib/rules/weekly";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Chase lists for one subteam: names only, never reasons or emails. For the
 * subteam's member lead and assistant lead, its mentors, and planners. Days
 * without the lead moved to the Coverage tab, and no coverage shows here.
 */
export default async function SubteamPage({ searchParams }: { searchParams: Promise<{ subteam?: string }> }) {
  const viewer = await requireAllowed(canViewSomeSubteam);
  const season = await getActiveSeason();
  if (!season) return <p>No active season yet.</p>;
  const all = await prisma.subteam.findMany({ where: { seasonId: season.id }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const mine = isPlanner(viewer) ? all : all.filter((s) => viewableSubteamIds(viewer).includes(s.id));
  const requested = (await searchParams).subteam;
  const subteam = requested ? all.find((s) => s.id === requested) : mine[0];
  if (!subteam || !canViewSubteam(viewer, subteam.id)) notFound();

  const today = zonedDate(new Date(), season.timeZone);
  const fromWeek = iso(mondayOf(parseDateOnly(today < iso(season.startDate) ? iso(season.startDate) : today)));
  const members = await prisma.subteamMembership.findMany({
    where: { subteamId: subteam.id },
    select: { personId: true, isPrimary: true, role: true, person: { select: { displayName: true, kind: true, active: true } } },
    orderBy: { person: { displayName: "asc" } },
  });
  const name = new Map(members.map((m) => [m.personId, m.person.displayName]));
  const checkMembers: SubteamMember[] = members.map((m) => ({
    personId: m.personId,
    kind: m.person.kind,
    active: m.person.active,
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
    .filter((m) => m.isPrimary && m.person.kind === "MEMBER" && m.person.active && !missing.includes(m.personId))
    .map((m) => {
      const failing = weeks
        .map((w) => checkWeek({ id: m.personId, kind: "MEMBER", isLeadOrAssistant: leadRoles.has(m.personId) }, w, ruleShifts, ruleSignups, season))
        .filter((r) => r.warnings.some((x) => x.rule !== "WEEKLY_MAXIMUM"));
      return { personId: m.personId, failing };
    })
    .filter((x) => x.failing.length > 0);

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">{subteam.name}</h1>
        {mine.length > 1 && (
          <form method="get" className="flex gap-2">
            <select name="subteam" defaultValue={subteam.id} aria-label="Subteam" className={inputClass}>
              {mine.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button className="min-h-11 rounded-md border border-border px-4">Show</button>
          </form>
        )}
        <div className="flex flex-wrap gap-x-4 text-sm">
          <Link href={`/coverage?subteam=${subteam.id}`} className="text-primary underline">
            This subteam&apos;s coverage, shift by shift
          </Link>
          <a href={`/subteam/export?subteam=${subteam.id}`} className="text-primary underline" data-testid="export-csv">
            Download signups (CSV)
          </a>
        </div>
      </div>

      <div data-testid="not-signed-up">
        <h2 className="font-medium">Not signed up yet ({missing.length})</h2>
        <p className="text-sm text-muted-foreground">
          Members of this subteam with no shifts this season (mentors are not listed). Deadline:{" "}
          {season.signupDeadline.toLocaleDateString("en-US", { timeZone: season.timeZone, month: "short", day: "numeric" })}.
        </p>
        <ul className="mt-1 list-disc pl-5">
          {missing.map((id) => (
            <li key={id}>{name.get(id)}</li>
          ))}
        </ul>
      </div>

      <div data-testid="not-active">
        <h2 className="font-medium">Below the weekly minimum ({notActive.length})</h2>
        <p className="text-sm text-muted-foreground">
          Members with an upcoming week under {season.minShiftsPerWeek} shifts ({season.leadMinShiftsPerWeek} for leads)
          {season.requiredWeekdays.length > 0 ? ` or without a ${weekdayList(season.requiredWeekdays)} shift` : ""}.
        </p>
        <ul className="mt-1 space-y-1">
          {notActive.map((x) => (
            <li key={x.personId}>
              <span className="font-medium">{name.get(x.personId)}</span>
              <span className="block text-sm text-muted-foreground">
                {x.failing.length} {x.failing.length === 1 ? "week" : "weeks"}, from the week of{" "}
                {formatLongDate(parseDateOnly(x.failing[0].week))}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <SkillCoverage subteamId={subteam.id} seasonId={season.id} ruleShifts={ruleShifts} ruleSignups={ruleSignups} />

      <SubteamCalendarLink subteamId={subteam.id} />

    </section>
  );
}

async function SubteamCalendarLink({ subteamId }: { subteamId: string }) {
  const s = await prisma.subteam.findUniqueOrThrow({ where: { id: subteamId }, select: { calendarToken: true } });
  const base = (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return (
    <div className="space-y-2" data-testid="subteam-calendar">
      <h2 className="font-medium">Subteam calendar link</h2>
      <p className="text-sm text-muted-foreground">
        A calendar of this subteam&apos;s shifts with the names of who is coming, for Google Calendar or a phone.
        <strong> Anyone with the link sees those names and schedules</strong>, so keep it among the subteam&apos;s leads
        and mentors. Make a new link if it is shared too widely, or when a lead or mentor leaves the subteam.
      </p>
      {s.calendarToken ? (
        <>
          <CopyField value={`${base}/cal/${s.calendarToken}.ics`} testId="subteam-calendar-url" />
          <ActionForm action={makeSubteamCalendarLink} submitLabel="Make a new link" confirm="The old link stops working. Make a new one?" testId="subteam-reset-link">
            <input type="hidden" name="subteamId" value={subteamId} />
          </ActionForm>
        </>
      ) : (
        <ActionForm action={makeSubteamCalendarLink} submitLabel="Make the subteam calendar link" testId="subteam-make-link">
          <input type="hidden" name="subteamId" value={subteamId} />
        </ActionForm>
      )}
    </div>
  );
}

async function SkillCoverage({
  subteamId,
  seasonId,
  ruleShifts,
  ruleSignups,
}: {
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
    <div className="space-y-2" data-testid="skill-coverage">
      <h2 className="font-medium">Machine skills ({gaps.length} upcoming shifts with a gap)</h2>
      <p className="text-sm text-muted-foreground">
        A gap is a required skill ({s.requiredSkills.join(", ")}) that nobody signed up for the shift holds, from the
        latest Star Chart.{" "}
        {last
          ? `Star Chart imported ${last.importedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}${last.importedBy ? ` by ${last.importedBy.displayName}` : ""}.`
          : "No Star Chart imported yet."}
      </p>
      {gaps.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Show the shifts</summary>
          <ul className="mt-1 space-y-1 text-sm" data-testid="skill-gaps">
            {gaps.map(({ sh, missing }) => (
              <li key={sh.id}>
                <span className="rounded bg-amber-500/20 px-1">
                  {formatLongDate(sh.localDate)}, {formatTime(sh.startLocal)} · {sh.name}
                </span>
                : no {missing.join(", ")}
              </li>
            ))}
          </ul>
        </details>
      )}
      <ActionForm action={importStarChart} submitLabel="Import Star Chart CSV" testId="star-chart-import" confirm="This replaces the current Star Chart sign-offs. Continue?">
        <input type="hidden" name="subteamId" value={subteamId} />
        <input type="file" name="file" accept=".csv,text/csv" className={inputClass} />
        <textarea name="csv" rows={3} placeholder={`email,${s.requiredSkills.join(",")}`} className={`${inputClass} py-2 font-mono text-sm`} aria-label="Or paste the CSV" />
      </ActionForm>
    </div>
  );
}
