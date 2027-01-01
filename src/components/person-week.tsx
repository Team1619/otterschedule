import { ActionForm, type Confirm } from "@/components/action-form";
import { buttonVariants, Icon, LinkButton, Radio, Select, TextField } from "@/components/m3";
import { WeekNav } from "@/components/week-nav";
import { drop, runningLate, signUp, switchSubteam } from "@/app/(app)/schedule/actions";
import { plannerAdd, plannerDrop, plannerLate, plannerSwitchSubteam } from "@/app/(app)/planner/people/actions";
import { dayLabel, dayMarkers, noShiftsText } from "@/lib/calendar/no-shifts";
import { iso, weekDays } from "@/lib/calendar/weeks";
import { loadWorkloads } from "@/lib/coverage/workload";
import { longestRun, runText } from "@/lib/coverage/workload-text";
import { prisma } from "@/lib/db";
import { formatTime, hasStarted, weekdayOf, zonedDate } from "@/lib/dates";
import { mentorCount } from "@/lib/rules/two-mentors";
import { atCap, targetsOf } from "@/lib/rules/targets";
import { checkWeek } from "@/lib/rules/weekly";
import { defaultSubteam, usualSubteams } from "@/lib/signups/default-subteam";
import { REASON_LABEL } from "@/lib/signups/policy";
import { afterDeadline, repeatOpen } from "@/lib/signups/service";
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
  mentorMaxShiftsPerWeek: number;
  longRunDays: number;
  mentorLongRunDays: number;
  requiredWeekdays: number[];
  minCalendarShiftsForWeeklyCheck: number;
  signupDeadline: Date;
  timeZone: string;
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
  focusShiftId,
  canEditShifts = false,
}: {
  person: WeekPerson;
  season: Season;
  week: Date;
  mode: "self" | "planner";
  basePath: string;
  /** A shift to scroll to and mark, when arriving from a link to it (Coverage, Home). */
  focusShiftId?: string;
  /** Planners on their own Schedule: a link to change each shift itself. */
  canEditShifts?: boolean;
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
  const workIds = shifts.map((s) => s.id);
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
  const ruleShifts = shifts.map((s) => ({ id: s.id, localDate: iso(s.localDate), status: s.status }));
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

  // A long run of days touching this week, whichever weeks it spans.
  const longRun = longestRun(
    (await loadWorkloads(season, [person])).get(person.id)!.longRuns.filter((r) => r.to >= iso(days[0]) && r.from <= iso(days[6])),
  );

  const subteams = person.memberships.map((m) => m.subteam);
  const primary = person.memberships.find((m) => m.isPrimary)?.subteam.id ?? subteams[0]?.id;
  const subteamName = new Map(subteams.map((s) => [s.id, s.name]));
  // Someone on two or more subteams: the picker starts on the subteam they already use for
  // the same weekly shift in other weeks, else their primary one.
  const usual =
    subteams.length > 1
      ? usualSubteams(
          (
            await prisma.signup.findMany({
              where: { personId: person.id, status: { in: ["PLANNED", "ATTENDED"] }, shift: { seasonId: season.id } },
              select: { subteamId: true, shift: { select: { templateId: true, localDate: true } } },
              orderBy: { shift: { startsAt: "asc" } },
            })
          ).map((x) => ({ templateId: x.shift.templateId, weekday: weekdayOf(x.shift.localDate), subteamId: x.subteamId })),
          subteamIds,
        )
      : new Map<string, string>();
  const startOn = (s: { templateId: string | null; localDate: Date }) =>
    defaultSubteam({ templateId: s.templateId, weekday: weekdayOf(s.localDate) }, usual, primary);
  const unit = person.kind === "MENTOR" ? "mentor" : "member";
  const planner = mode === "planner";
  const act = planner
    ? { add: plannerAdd, drop: plannerDrop, late: plannerLate, sub: plannerSwitchSubteam }
    : { add: signUp, drop, late: runningLate, sub: switchSubteam };
  // Through the signup deadline a drop needs no reason and nobody is notified.
  const now = new Date();
  const today = zonedDate(now, season.timeZone);
  const reasonNeeded = afterDeadline(season, now);
  // Repeat weekly: for oneself only through the signup deadline, unless an admin keeps it open;
  // planners keep it.
  const showRepeat = planner || (await repeatOpen(season, now));

  // For the week picker: the days this person is signed up for, across the season.
  const signedUpDays = [
    ...new Set(
      (
        await prisma.signup.findMany({
          where: { personId: person.id, status: { in: ["PLANNED", "ATTENDED"] }, shift: { seasonId: season.id, status: "OPEN" } },
          select: { shift: { select: { localDate: true } } },
        })
      ).map((x) => iso(x.shift.localDate)),
    ),
  ];

  const dropConfirm = shortAfterDropConfirm;

  return (
    <div className="space-y-4">
      {/* On a phone the button takes its own row, so the week's dates stay on one line. */}
      <div className="flex flex-wrap items-center gap-2">
        <WeekNav monday={days[0]} season={season} basePath={basePath} marked={signedUpDays} />
        {showRepeat ? (
          <LinkButton href={`${basePath}/repeat`} variant="tonal" icon="repeat" className="grow medium:grow-0" data-testid="repeat-link">
            Repeat weekly
          </LinkButton>
        ) : (
          // Where adding is closed for oneself after the deadline, stopping a weekly shift is not.
          <LinkButton href={`${basePath}/repeat?action=stop`} variant="tonal" icon="repeat" className="grow medium:grow-0" data-testid="stop-link">
            Stop repeating
          </LinkButton>
        )}
      </div>

      <div
        className={cn(
          "rounded-shape-md px-4 py-3",
          summary.warnings.length || longRun ? "bg-warning-container text-on-warning-container" : "bg-surface-container text-on-surface",
        )}
        data-testid="week-summary"
      >
        <p className="text-title-s">
          {summary.planned} {summary.planned === 1 ? "shift" : "shifts"} this week
          {summary.checked ? "" : person.kind === "MEMBER" ? " (no weekly minimum this week)" : ""}
        </p>
        {summary.warnings.map((w) => (
          <p key={w.rule} className="flex items-center gap-2 text-body-m" data-testid="week-warning">
            <Icon name="warning" size={18} />
            {w.message}
          </p>
        ))}
        {longRun && (
          <p className="flex items-center gap-2 text-body-m" data-testid="week-long-run">
            <Icon name="warning" size={18} />
            {runText(longRun)}.{mode === "self" && " A day off helps."}
          </p>
        )}
      </div>

      <ol className="space-y-5">
        {days.map((d) => {
          const list = shifts.filter((s) => iso(s.localDate) === iso(d));
          return (
            <li key={iso(d)} data-date={iso(d)} className="space-y-2">
              <h2 className={cn("text-title-s", iso(d) === today ? "text-primary" : "text-on-surface-variant")}>
                {d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" })}
                {iso(d) === today ? " · Today" : ""}
                {dayLabel(markers.get(iso(d)), list.length) && (
                  <span data-testid="day-label"> · {dayLabel(markers.get(iso(d)), list.length)}</span>
                )}
              </h2>
              {list.length === 0 ? (
                <p className="text-body-m text-on-surface-variant" data-testid="no-shifts">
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
                    return (
                      <li
                        key={s.id}
                        id={`shift-${s.id}`}
                        data-testid="shift"
                        data-shift-id={s.id}
                        data-state={cancelled ? "cancelled" : active ? "signed-up" : "open"}
                        data-focused={focusShiftId === s.id ? "true" : undefined}
                        className={cn(
                          "scroll-mt-24 space-y-3 rounded-shape-md p-4 [--field-bg:var(--md-sys-color-surface)]",
                          focusShiftId === s.id && "ring-2 ring-primary ring-offset-2 ring-offset-surface",
                          cancelled
                            ? "border border-outline-variant text-on-surface-variant"
                            : active
                              ? "bg-secondary-container text-on-secondary-container [--field-bg:var(--md-sys-color-secondary-container)]"
                              : "border border-outline-variant",
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <span className={cn("min-w-0", cancelled && "line-through")}>
                            <time className="block text-title-m" data-numeric>
                              {formatTime(s.startLocal)}–{formatTime(s.endLocal)}
                            </time>
                            <span className="block text-body-m">
                              {s.name}
                              {s.code ? ` · ${s.code}` : ""}
                              {s.meals.length ? ` · ${s.meals.map((m) => MEAL[m]).join(", ")}` : ""}
                            </span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end gap-1 text-label-l">
                            {cancelled && (
                              <span className="rounded-shape-sm bg-error-container px-2 py-0.5 text-on-error-container">Cancelled</span>
                            )}
                            {active && (
                              <span className="inline-flex items-center gap-1" data-testid="signed-up">
                                <Icon name="check_circle" size={18} filled />
                                {my.subteam.name}
                              </span>
                            )}
                            {active && my.reason === "LATE" && (
                              <span className="inline-flex items-center gap-1 text-label-m">
                                <Icon name="directions_run" size={18} />
                                Running late
                              </span>
                            )}
                            {my?.status === "DROPPED" && (
                              <span className="text-label-m text-on-surface-variant">
                                Dropped{my.reason ? ` (${REASON_LABEL[my.reason]})` : ""}
                              </span>
                            )}
                            {/* The shift itself, for planners: secondary to signing up. */}
                            {canEditShifts && !started && (
                              <LinkButton
                                href={`/planner/shifts/${s.id}`}
                                variant="text"
                                icon="edit"
                                className={cn("-my-1 -mr-3", active && "text-on-secondary-container")}
                                data-testid="edit-shift"
                              >
                                Edit
                              </LinkButton>
                            )}
                          </span>
                        </div>

                        {!cancelled && (
                          <p className={cn("text-body-m", active ? "" : "text-on-surface-variant")} data-testid="shift-count">
                            {(() => {
                              const all = person.kind === "MENTOR" ? ` · ${mentors} ${mentors === 1 ? "mentor" : "mentors"} in all` : "";
                              // On two or more subteams: every one of them, so the picker's choice is informed.
                              if (subteams.length > 1) {
                                return `${unit === "mentor" ? "Mentors" : "Members"}: ${subteams.map((t) => `${t.name} ${countFor(s.id, t.id)}`).join(" · ")}${all}`;
                              }
                              const sub = active ? my.subteamId : primary;
                              const here = countFor(s.id, sub);
                              return `${here} ${subteamName.get(sub) ?? ""} ${here === 1 ? unit : `${unit}s`}${all}`;
                            })()}
                          </p>
                        )}

                        {!cancelled && !started && !active && atCapFor(s.id).length > 0 && (
                          <p
                            className="inline-flex items-center gap-1 rounded-shape-sm bg-warning-container px-2 py-0.5 text-label-l text-on-warning-container"
                            data-testid="at-cap"
                          >
                            At cap
                            {subteams.length > 1 ? `: ${atCapFor(s.id).map((t) => t.name).join(", ")}` : ""}
                          </p>
                        )}

                        {!cancelled && !started && !active && (
                          <ActionForm
                            action={act.add}
                            submitLabel={my?.status === "DROPPED" ? "Sign up again" : "Sign up"}
                            submitIcon="event_available"
                            testId="sign-up"
                            className="flex flex-wrap items-center gap-2 space-y-0"
                          >
                            {planner && <input type="hidden" name="personId" value={person.id} />}
                            <input type="hidden" name="shiftId" value={s.id} />
                            {subteams.length > 1 ? (
                              <Select label="Subteam" name="subteamId" defaultValue={startOn(s)} className="min-w-48 flex-1">
                                {subteams.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                    {atCapFor(s.id).some((c) => c.id === t.id) ? " (at cap)" : ""}
                                  </option>
                                ))}
                              </Select>
                            ) : (
                              <input type="hidden" name="subteamId" value={primary} />
                            )}
                          </ActionForm>
                        )}

                        {active && !cancelled && !hasStarted(s.endsAt) && (
                          <div className="flex flex-wrap items-start gap-2">
                            {!started &&
                              (reasonNeeded ? (
                                <details className="group/drop w-full" data-testid="drop">
                                  <summary className="w-fit cursor-pointer list-none rounded-shape-full focus-ring [&::-webkit-details-marker]:hidden">
                                    <span className={cn(buttonVariants({ variant: "outlined" }), "border-error text-error")}>Drop</span>
                                  </summary>
                                  <ActionForm
                                    action={act.drop}
                                    submitLabel="Drop this shift"
                                    submitVariant="danger"
                                    className="mt-3 space-y-4"
                                    confirm={dropConfirm(shortAfterDrop)}
                                  >
                                    {shortAfterDrop && (
                                      <p className="flex items-start gap-2 text-body-m text-error" data-testid="mentor-drop-warning">
                                        <Icon name="warning" size={20} className="mt-px" />
                                        {shortAfterDrop}
                                      </p>
                                    )}
                                    {planner && <input type="hidden" name="personId" value={person.id} />}
                                    <input type="hidden" name="signupId" value={my.id} />
                                    <fieldset>
                                      <legend className="text-title-s">Reason (required)</legend>
                                      <div className="flex flex-wrap gap-x-4">
                                        {(["SICK", "CONFLICT"] as const).map((r) => (
                                          <Radio key={r} name="reason" value={r} required>
                                            {REASON_LABEL[r]}
                                          </Radio>
                                        ))}
                                      </div>
                                    </fieldset>
                                    <TextField
                                      label="Note (optional)"
                                      name="note"
                                      maxLength={200}
                                      supportingText={planner ? undefined : "Only you, mentors and planners see this."}
                                    />
                                    <p className="text-body-s text-on-surface-variant">The subteam&apos;s leads are told in its Slack channel.</p>
                                  </ActionForm>
                                </details>
                              ) : (
                                <ActionForm
                                  action={act.drop}
                                  submitLabel="Drop"
                                  submitVariant="outlined"
                                  testId="drop"
                                  className="space-y-0"
                                  confirm={dropConfirm(shortAfterDrop)}
                                >
                                  {planner && <input type="hidden" name="personId" value={person.id} />}
                                  <input type="hidden" name="signupId" value={my.id} />
                                </ActionForm>
                              ))}
                            {(my.reason !== "LATE" || (!started && subteams.length > 1)) && (
                              <details className="group/more w-full" data-testid="more">
                                <summary className="w-fit cursor-pointer list-none rounded-shape-full focus-ring [&::-webkit-details-marker]:hidden">
                                  <span className={buttonVariants({ variant: "text" })}>
                                    More
                                    <Icon name="keyboard_arrow_down" size={18} className="transition-transform group-open/more:rotate-180" />
                                  </span>
                                </summary>
                                <div className="mt-3 space-y-4">
                                  {my.reason !== "LATE" && (
                                    <ActionForm
                                      action={act.late}
                                      submitLabel="I'm running late"
                                      submitVariant="tonal"
                                      submitIcon="directions_run"
                                      testId="late"
                                      className="space-y-3"
                                    >
                                      <input type="hidden" name="signupId" value={my.id} />
                                      <TextField
                                        label="Note (optional)"
                                        name="note"
                                        maxLength={200}
                                        supportingText={
                                          planner
                                            ? "For example: there by 6:30."
                                            : "For example: there by 6:30. Everyone sees that you are running late; only you, mentors and planners see this note."
                                        }
                                      />
                                    </ActionForm>
                                  )}
                                  {!started && subteams.length > 1 && (
                                    <ActionForm
                                      action={act.sub}
                                      submitLabel="Change subteam"
                                      submitVariant="tonal"
                                      testId="change-subteam"
                                      className="flex flex-wrap items-center gap-2 space-y-0"
                                    >
                                      <input type="hidden" name="signupId" value={my.id} />
                                      <Select label="Subteam" name="subteamId" defaultValue={my.subteamId} className="min-w-48 flex-1">
                                        {subteams.map((t) => (
                                          <option key={t.id} value={t.id}>
                                            {t.name}
                                          </option>
                                        ))}
                                      </Select>
                                    </ActionForm>
                                  )}
                                </div>
                              </details>
                            )}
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

/** The dialog a mentor sees before a drop that leaves the shift short. */
function shortAfterDropConfirm(shortAfterDrop: string | null): Confirm | undefined {
  return shortAfterDrop ? { title: "Drop anyway?", body: shortAfterDrop, confirmLabel: "Drop" } : undefined;
}
