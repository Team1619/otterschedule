import Link from "next/link";
import { ActionForm, Field, inputClass } from "@/components/action-form";
import { drop, runningLate, signUp, switchSubteam } from "@/app/(app)/my-shifts/actions";
import { plannerAdd, plannerDrop, plannerLate, plannerSwitchSubteam } from "@/app/(app)/planner/people/actions";
import { dayLabel, dayMarkers, noShiftsText } from "@/lib/calendar/no-shifts";
import { iso, weekDays } from "@/lib/calendar/weeks";
import { prisma } from "@/lib/db";
import { addDays, formatTime, hasStarted } from "@/lib/dates";
import { mentorCount } from "@/lib/rules/two-mentors";
import { atCap, targetsOf } from "@/lib/rules/targets";
import { checkWeek } from "@/lib/rules/weekly";
import { REASON_LABEL } from "@/lib/signups/policy";
import { afterDeadline } from "@/lib/signups/service";
import { cn } from "@/lib/utils";

export interface WeekPerson {
  id: string;
  displayName: string;
  kind: "MEMBER" | "MENTOR" | "VOLUNTEER";
  memberships: {
    isPrimary: boolean;
    role: "NONE" | "LEAD" | "ASSISTANT_LEAD" | "LEAD_MENTOR";
    subteam: { id: string; name: string };
  }[];
}

interface Season {
  id: string;
  startDate: Date;
  endDate: Date;
  minMentorsPerShift: number;
  minShiftsPerWeek: number;
  leadMinShiftsPerWeek: number;
  maxShiftsPerWeek: number;
  requireTueOrThu: boolean;
  minCalendarShiftsForWeeklyCheck: number;
  signupDeadline: Date;
}

const MEAL = { LUNCH: "Lunch", DINNER: "Dinner" } as const;

/**
 * One week of a person's schedule with signup controls. mode "self": the signed-in person's
 * own schedule. mode "planner": a planner editing someone else's (rule warnings to confirm).
 */
export async function PersonWeek({
  person,
  season,
  week,
  mode,
  basePath,
}: {
  person: WeekPerson;
  season: Season;
  week: Date;
  mode: "self" | "planner";
  basePath: string;
}) {
  const days = weekDays(week);
  const markers = dayMarkers(
    await prisma.specialDate.findMany({
      where: { seasonId: season.id, type: { in: ["NO_MEETING", "FULL_DAY"] }, date: { gte: days[0], lte: days.at(-1)! } },
      select: { date: true, type: true, label: true },
    }),
  );
  const shifts = await prisma.shift.findMany({
    where: { seasonId: season.id, localDate: { gte: days[0], lte: days[6] } },
    orderBy: [{ startsAt: "asc" }, { name: "asc" }],
  });
  const workIds = shifts.filter((s) => s.type === "WORK_SHIFT").map((s) => s.id);
  // This person's own signups in full (their reason is theirs to see, or a planner's).
  const own = await prisma.signup.findMany({
    where: { shiftId: { in: workIds }, personId: person.id },
    include: {
      subteam: { select: { name: true } },
      person: { select: { kind: true, active: true } },
    },
  });
  // Other mentors' signups, for the two-mentor count only: never their reasons or notes.
  const otherMentors = await prisma.signup.findMany({
    where: { shiftId: { in: workIds }, personId: { not: person.id }, person: { kind: "MENTOR" } },
    select: { personId: true, shiftId: true, status: true, person: { select: { kind: true, active: true } } },
  });
  // The plain count on each shift: a member sees how many members of their
  // own subteam are signed up; a mentor sees mentors of their own subteam and mentors for the
  // whole team. Counts only; active people's planned or attended signups.
  const subteamIds = person.memberships.map((m) => m.subteam.id);
  const ownKind = person.kind === "MENTOR" ? "MENTOR" : "MEMBER";
  const perSubteam = await prisma.signup.groupBy({
    by: ["shiftId", "subteamId"],
    where: {
      shiftId: { in: workIds },
      subteamId: { in: subteamIds },
      status: { in: ["PLANNED", "ATTENDED"] },
      person: { active: true, kind: ownKind },
    },
    _count: { _all: true },
  });
  const countFor = (shiftId: string, subteamId: string) =>
    perSubteam.find((g) => g.shiftId === shiftId && g.subteamId === subteamId)?._count._all ?? 0;
  // At cap: for a member, which of their core subteams already have their cap
  // of members on a shift. Members only; the cap warns before signing up, never blocks.
  const capTargets =
    person.kind === "MEMBER"
      ? (
          await prisma.subteam.findMany({
            where: { id: { in: subteamIds } },
            select: { id: true, name: true, memberMin: true, memberGoal: true, memberOptimal: true, memberCap: true },
          })
        ).flatMap((t) => {
          const targets = targetsOf(t);
          return targets ? [{ id: t.id, name: t.name, targets }] : [];
        })
      : [];
  // For a member, perSubteam counts members, which is what the cap counts.
  const atCapFor = (shiftId: string) => capTargets.filter((t) => atCap(countFor(shiftId, t.id), t.targets));
  const mine = new Map(own.map((s) => [s.shiftId, s]));
  const ruleSignups = [...own, ...otherMentors].map((s) => ({
    personId: s.personId,
    personKind: s.person.kind,
    personActive: s.person.active,
    shiftId: s.shiftId,
    status: s.status,
  }));
  const ruleShifts = shifts.map((s) => ({ id: s.id, localDate: iso(s.localDate), type: s.type, status: s.status }));
  const summary = checkWeek(
    {
      id: person.id,
      kind: person.kind,
      isLeadOrAssistant: person.kind === "MEMBER" && person.memberships.some((m) => m.role === "LEAD" || m.role === "ASSISTANT_LEAD"),
    },
    iso(days[0]),
    ruleShifts,
    ruleSignups,
    season,
  );

  const subteams = person.memberships.map((m) => m.subteam);
  const primary = person.memberships.find((m) => m.isPrimary)?.subteam.id ?? subteams[0]?.id;
  const subteamName = new Map(subteams.map((s) => [s.id, s.name]));
  const planner = mode === "planner";
  const act = planner
    ? { add: plannerAdd, drop: plannerDrop, late: plannerLate, sub: plannerSwitchSubteam }
    : { add: signUp, drop, late: runningLate, sub: switchSubteam };
  // Through the signup deadline a drop needs no reason and nobody is notified.
  const reasonNeeded = afterDeadline(season, new Date());
  // Repeat weekly: for oneself only through the signup deadline; planners keep it.
  const showRepeat = planner || !reasonNeeded;

  const prev = addDays(days[0], -7);
  const next = addDays(days[0], 7);
  const inSeason = (d: Date) => d <= season.endDate && addDays(d, 6) >= season.startDate;
  const weekHref = (d: Date) => `${basePath}?week=${iso(d)}`;

  return (
    <div className="space-y-4">
      {showRepeat && (
        <Link
          href={`${basePath}/repeat`}
          className="flex min-h-11 items-center justify-center rounded-md border border-primary px-4 font-medium text-primary"
          data-testid="repeat-link"
        >
          Repeat weekly
        </Link>
      )}

      <nav className="flex items-center justify-between gap-2 text-sm" aria-label="Week">
        {inSeason(prev) ? (
          <Link href={weekHref(prev)} className="min-h-10 rounded-md px-3 py-2 hover:bg-muted">
            ← Previous week
          </Link>
        ) : (
          <span />
        )}
        <span className="font-medium" data-testid="week-label">
          {days[0].toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })} –{" "}
          {days[6].toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })}
        </span>
        {inSeason(next) ? (
          <Link href={weekHref(next)} className="min-h-10 rounded-md px-3 py-2 hover:bg-muted">
            Next week →
          </Link>
        ) : (
          <span />
        )}
      </nav>

      <div
        className={cn("rounded-md border px-3 py-2", summary.warnings.length ? "border-danger/60" : "border-border")}
        data-testid="week-summary"
      >
        <p className="font-medium">
          {summary.planned} {summary.planned === 1 ? "shift" : "shifts"} this week
          {summary.checked ? "" : person.kind === "MEMBER" ? " (no weekly minimum this week)" : ""}
        </p>
        {summary.warnings.map((w) => (
          <p key={w.rule} className="text-sm text-danger" data-testid="week-warning">
            {w.message}
          </p>
        ))}
      </div>

      <ol className="space-y-3">
        {days.map((d) => {
          const list = shifts.filter(
            (s) => iso(s.localDate) === iso(d) && s.type === "WORK_SHIFT",
          );
          return (
            <li key={iso(d)} data-date={iso(d)}>
              <h2 className="mb-1 text-sm font-medium text-muted-foreground">
                {d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" })}
                {dayLabel(markers.get(iso(d)), list.length) && (
                  <span data-testid="day-label"> · {dayLabel(markers.get(iso(d)), list.length)}</span>
                )}
              </h2>
              {list.length === 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="no-shifts">
                  {noShiftsText(markers.get(iso(d)))}
                </p>
              ) : (
                <ul className="space-y-2">
                  {list.map((s) => {
                    const my = mine.get(s.id);
                    const active = my && (my.status === "PLANNED" || my.status === "ATTENDED");
                    const started = hasStarted(s.startsAt);
                    const cancelled = s.status === "CANCELLED";
                    const mentors = mentorCount(s.id, ruleSignups);
                    // The mentor drop warning: shown only when dropping, never as
                    // a standing flag on the shift. A planner gets the service's rule warning instead.
                    const shortAfterDrop =
                      !planner && person.kind === "MENTOR" && mentors <= season.minMentorsPerShift
                        ? `Only ${mentors} ${mentors === 1 ? "mentor is" : "mentors are"} signed up. Dropping leaves this shift with fewer than ${season.minMentorsPerShift} mentors.`
                        : null;
                    const label = (
                      <span className={cn(cancelled && "line-through")}>
                        <span className="block font-medium">
                          {formatTime(s.startLocal)}–{formatTime(s.endLocal)}
                        </span>
                        <span className="block text-sm">
                          {s.name}
                          {s.code ? ` · ${s.code}` : ""}
                          {s.meals.length ? ` · ${s.meals.map((m) => MEAL[m]).join(", ")}` : ""}
                        </span>
                      </span>
                    );
                    return (
                      <li
                        key={s.id}
                        data-testid="shift"
                        data-state={cancelled ? "cancelled" : active ? "signed-up" : "open"}
                        className={cn(
                          "space-y-2 rounded-md border px-3 py-2",
                          active && !cancelled ? "border-primary bg-primary/5" : "border-border",
                          cancelled && "opacity-70",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          {label}
                          <span className="shrink-0 text-right text-sm">
                            {cancelled && <span className="block font-medium text-danger">Cancelled</span>}
                            {active && (
                              <span className="block font-medium" data-testid="signed-up">
                                ✓ {my.subteam.name}
                              </span>
                            )}
                            {active && my.reason === "LATE" && <span className="block text-muted-foreground">Running late</span>}
                            {my?.status === "DROPPED" && (
                              <span className="block text-muted-foreground">
                                Dropped{my.reason ? ` (${REASON_LABEL[my.reason]})` : ""}
                              </span>
                            )}
                          </span>
                        </div>

                        {!cancelled && (
                          <p className="text-sm text-muted-foreground" data-testid="shift-count">
                            {(() => {
                              const sub = active ? my.subteamId : primary;
                              const name = subteamName.get(sub) ?? "";
                              const here = countFor(s.id, sub);
                              return person.kind === "MENTOR"
                                ? `${here} ${name} ${here === 1 ? "mentor" : "mentors"} · ${mentors} ${mentors === 1 ? "mentor" : "mentors"} in all`
                                : `${here} ${name} ${here === 1 ? "member" : "members"}`;
                            })()}
                          </p>
                        )}

                        {!cancelled && !started && !active && atCapFor(s.id).length > 0 && (
                          <p className="text-sm font-medium text-amber-700 dark:text-amber-400" data-testid="at-cap">
                            At cap
                            {subteams.length > 1 ? `: ${atCapFor(s.id).map((t) => t.name).join(", ")}` : ""}
                          </p>
                        )}

                        {!cancelled && !started && !active && (
                          <ActionForm action={act.add} submitLabel={my?.status === "DROPPED" ? "Sign up again" : "Sign up"} testId="sign-up" className="flex flex-wrap items-end gap-2 space-y-0">
                            {planner && <input type="hidden" name="personId" value={person.id} />}
                            <input type="hidden" name="shiftId" value={s.id} />
                            {subteams.length > 1 ? (
                              <select name="subteamId" defaultValue={primary} aria-label="Subteam" className={cn(inputClass, "w-auto flex-1")}>
                                {subteams.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input type="hidden" name="subteamId" value={primary} />
                            )}
                          </ActionForm>
                        )}

                        {active && !cancelled && !hasStarted(s.endsAt) && (
                          <div className="space-y-2 text-sm">
                            <div className="flex flex-wrap items-start gap-2">
                              {!started &&
                                (reasonNeeded ? (
                                  <details className="w-full" data-testid="drop">
                                    <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-danger px-4 font-medium text-danger">
                                      Drop
                                    </summary>
                                    <ActionForm
                                      action={act.drop}
                                      submitLabel="Drop this shift"
                                      className="mt-2 space-y-3"
                                      confirm={shortAfterDrop ? `${shortAfterDrop} Drop anyway?` : undefined}
                                    >
                                      {shortAfterDrop && (
                                        <p className="text-danger" data-testid="mentor-drop-warning">
                                          {shortAfterDrop}
                                        </p>
                                      )}
                                      {planner && <input type="hidden" name="personId" value={person.id} />}
                                      <input type="hidden" name="signupId" value={my.id} />
                                      <fieldset>
                                        <legend className="mb-1 font-medium">Reason (required)</legend>
                                        <div className="flex flex-wrap gap-2">
                                          {(["SICK", "CONFLICT"] as const).map((r) => (
                                            <label key={r} className="flex min-h-11 items-center gap-2 rounded-md border border-border px-3">
                                              <input type="radio" name="reason" value={r} required />
                                              {REASON_LABEL[r]}
                                            </label>
                                          ))}
                                        </div>
                                      </fieldset>
                                      <Field label="Note (optional)" hint={planner ? undefined : "Only you, mentors and planners see this."}>
                                        <input name="note" maxLength={200} className={inputClass} />
                                      </Field>
                                      <p className="text-xs text-muted-foreground">The subteam&apos;s leads are told in its Slack channel.</p>
                                    </ActionForm>
                                  </details>
                                ) : (
                                  <ActionForm
                                    action={act.drop}
                                    submitLabel="Drop"
                                    testId="drop"
                                    className="space-y-0"
                                    confirm={shortAfterDrop ? `${shortAfterDrop} Drop anyway?` : undefined}
                                  >
                                    {planner && <input type="hidden" name="personId" value={person.id} />}
                                    <input type="hidden" name="signupId" value={my.id} />
                                  </ActionForm>
                                ))}
                              {(my.reason !== "LATE" || (!started && subteams.length > 1)) && (
                                <details className="w-full" data-testid="more">
                                  <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-border px-4 font-medium">
                                    More
                                  </summary>
                                  <div className="mt-2 space-y-3">
                                    {my.reason !== "LATE" && (
                                      <ActionForm action={act.late} submitLabel="I'm running late" testId="late" className="space-y-2">
                                        <input type="hidden" name="signupId" value={my.id} />
                                        <Field label="Note (optional)" hint={planner ? undefined : "Everyone sees that you are running late. Only you, mentors and planners see this note."}>
                                          <input name="note" maxLength={200} placeholder="e.g. there by 6:30" className={inputClass} />
                                        </Field>
                                      </ActionForm>
                                    )}
                                    {!started && subteams.length > 1 && (
                                      <ActionForm action={act.sub} submitLabel="Change subteam" testId="change-subteam" className="flex flex-wrap items-end gap-2 space-y-0">
                                        <input type="hidden" name="signupId" value={my.id} />
                                        <select name="subteamId" defaultValue={my.subteamId} aria-label="Subteam" className={cn(inputClass, "w-auto flex-1")}>
                                          {subteams.map((t) => (
                                            <option key={t.id} value={t.id}>
                                              {subteamName.get(t.id)}
                                            </option>
                                          ))}
                                        </select>
                                      </ActionForm>
                                    )}
                                  </div>
                                </details>
                              )}
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
