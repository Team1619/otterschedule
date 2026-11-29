import Link from "next/link";
import { ActionForm, inputClass } from "@/components/action-form";
import type { WeekPerson } from "@/components/person-week";
import { repeatWeekly } from "@/app/(app)/my-shifts/actions";
import { plannerRepeat } from "@/app/(app)/planner/people/actions";
import { iso } from "@/lib/calendar/weeks";
import { prisma } from "@/lib/db";
import { formatLongDate, parseDateOnly } from "@/lib/dates";
import { checkWeek, weekOf } from "@/lib/rules/weekly";
import { allSlots, slotKey, type NotFilled } from "@/lib/signups/repeat";
import { previewRepeat } from "@/lib/signups/service";
import { parseSlots } from "@/lib/signups/slot-params";
import { cn } from "@/lib/utils";

type Params = Record<string, string | string[] | undefined>;

const WHY: Record<NotFilled["why"], string> = {
  HOLIDAY_SCHEDULE: "holiday schedule (add those shifts by hand)",
  NO_MEETING: "no meeting",
  DROPPED_BEFORE: "you dropped it earlier",
  CANCELLED: "cancelled",
};

/**
 * Repeat weekly: pick weekly
 * slots, preview, then add, for the whole season with nothing pre-ticked. Used for oneself
 * (through the signup deadline) and by a planner for someone else.
 */
export async function RepeatWeekly({
  person,
  season,
  from,
  params,
  mode,
  basePath,
  backHref,
}: {
  person: WeekPerson;
  season: { id: string; endDate: Date; minMentorsPerShift: number; minShiftsPerWeek: number; leadMinShiftsPerWeek: number; maxShiftsPerWeek: number; requireTueOrThu: boolean; minCalendarShiftsForWeeklyCheck: number };
  from: Date;
  params: Params;
  mode: "self" | "planner";
  basePath: string;
  backHref: string;
}) {
  const templates = await prisma.shiftTemplate.findMany({ where: { seasonId: season.id, type: "WORK_SHIFT" } });
  const slots = allSlots(templates);
  const subteams = person.memberships.map((m) => m.subteam);
  const primary = person.memberships.find((m) => m.isPrimary)?.subteam.id ?? subteams[0]?.id ?? "";

  const one = (k: string) => {
    const v = params[k];
    return typeof v === "string" ? v : Array.isArray(v) ? v[0] ?? null : null;
  };
  const chosenValues = ([] as string[]).concat(params.slot ?? []);
  const previewing = one("step") === "preview";

  // Nothing is pre-ticked: kickoff week has only weekend shifts.
  const ticked = new Set(chosenValues);

  const chosen = previewing ? parseSlots((k) => one(k), chosenValues) : [];
  const plan = previewing && chosen.length ? await previewRepeat(person.id, season.id, chosen, iso(from)) : null;

  // Weeks that would still break a weekly rule after adding (members only).
  let brokenWeeks: { week: string; messages: string[] }[] = [];
  if (plan && person.kind === "MEMBER") {
    const shifts = await prisma.shift.findMany({ where: { seasonId: season.id, localDate: { gte: from } } });
    const mine = await prisma.signup.findMany({ where: { personId: person.id, shiftId: { in: shifts.map((s) => s.id) } } });
    const ruleShifts = shifts.map((s) => ({ id: s.id, localDate: iso(s.localDate), type: s.type, status: s.status }));
    const after = [
      // Repeat weekly is refused for inactive people, so the preview treats this person as active.
      ...mine.map((s) => ({ personId: person.id, personKind: person.kind, personActive: true, shiftId: s.shiftId, status: s.status })),
      ...plan.toAdd.map((a) => ({ personId: person.id, personKind: person.kind, personActive: true, shiftId: a.shiftId, status: "PLANNED" as const })),
    ];
    const weeks = [...new Set(ruleShifts.map((s) => weekOf(s.localDate)))].sort();
    const isLead = person.memberships.some((m) => m.role === "LEAD" || m.role === "ASSISTANT_LEAD");
    brokenWeeks = weeks
      .map((w) => ({ week: w, messages: checkWeek({ id: person.id, kind: person.kind, isLeadOrAssistant: isLead }, w, ruleShifts, after, season).warnings.map((x) => x.message) }))
      .filter((w) => w.messages.length > 0);
  }

  const slotFields = (s: { templateId: string; weekday: number }) => {
    const key = slotKey(s);
    return subteams.length > 1 ? (
      <select name={`st-${key}`} defaultValue={one(`st-${key}`) ?? primary} aria-label="Subteam" className={cn(inputClass, "min-h-9 w-auto text-sm")}>
        {subteams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    ) : null;
  };

  return (
    <div className="space-y-4">
      <form method="get" action={basePath} className="space-y-3" data-testid="repeat-pick">
        <input type="hidden" name="step" value="preview" />
        <input type="hidden" name="from" value={iso(from)} />
        {subteams.length === 1 && <input type="hidden" name="defaultSubteam" value={primary} />}
        <p className="text-sm text-muted-foreground">
          Tick the shifts you come to every week. They are added for the whole season, from kickoff to the last
          meeting; shifts that have already started are left alone. Holidays and spring break run a different schedule,
          so they are not filled; add those by hand. Nothing is dropped.
        </p>
        <fieldset className="space-y-2">
          <legend className="mb-1 font-medium">Every week, I come to</legend>
          {slots.map((s) => (
            <div key={slotKey(s)} className="flex flex-wrap items-center gap-2">
              <label className="flex min-h-11 flex-1 items-center gap-2 rounded-md border border-border px-3">
                <input type="checkbox" name="slot" value={slotKey(s)} defaultChecked={ticked.has(slotKey(s))} />
                {s.label}
              </label>
              {slotFields(s)}
            </div>
          ))}
        </fieldset>
        <button className="min-h-11 rounded-md border border-border px-4 font-medium">Preview</button>
      </form>

      {previewing && !plan && <p className="text-danger">Pick at least one weekly shift.</p>}

      {plan && (
        <section className="space-y-3 rounded-md border border-primary p-3" data-testid="repeat-preview">
          <h2 className="font-medium">
            {plan.toAdd.length === 0
              ? "Nothing to add."
              : `Adds ${plan.toAdd.length} shifts, ${formatLongDate(parseDateOnly(plan.toAdd[0].localDate))} to ${formatLongDate(parseDateOnly(plan.toAdd.at(-1)!.localDate))}`}
          </h2>
          {plan.alreadySignedUp > 0 && <p className="text-sm">{plan.alreadySignedUp} you already have stay as they are.</p>}
          {plan.notFilled.length > 0 && (
            <details className="text-sm" open={plan.notFilled.some((n) => n.why === "HOLIDAY_SCHEDULE")}>
              <summary className="cursor-pointer font-medium">Not filled ({plan.notFilled.length})</summary>
              <ul className="mt-1 space-y-1" data-testid="not-filled">
                {plan.notFilled.map((n) => (
                  <li key={`${n.localDate}-${n.slot}`}>
                    {formatLongDate(parseDateOnly(n.localDate))}, {n.slot}: {WHY[n.why]}
                    {n.label ? ` (${n.label})` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {plan.overCap.length > 0 && (
            <details className="text-sm" data-testid="over-cap">
              <summary className="cursor-pointer font-medium">
                Over a subteam&apos;s cap ({plan.overCap.length}): added anyway
              </summary>
              <ul className="mt-1 space-y-1">
                {plan.overCap.map((o) => (
                  <li key={o.shiftId}>
                    {formatLongDate(parseDateOnly(o.localDate))}: {o.subteamName} already has {o.members} members
                  </li>
                ))}
              </ul>
            </details>
          )}
          {brokenWeeks.length > 0 && (
            <div className="text-sm" data-testid="weeks-still-short">
              <p className="font-medium text-danger">Weeks that will still need adjusting</p>
              <ul className="mt-1 space-y-1">
                {brokenWeeks.map((w) => (
                  <li key={w.week}>
                    <Link href={`${backHref}?week=${w.week}`} className="underline">
                      Week of {formatLongDate(parseDateOnly(w.week))}
                    </Link>
                    : {w.messages.join(" ")}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {plan.toAdd.length > 0 && (
            <ActionForm action={mode === "planner" ? plannerRepeat : repeatWeekly} submitLabel={`Add ${plan.toAdd.length} shifts`} testId="repeat-apply">
              {mode === "planner" && <input type="hidden" name="personId" value={person.id} />}
              <input type="hidden" name="from" value={iso(from)} />
              {subteams.length === 1 && <input type="hidden" name="defaultSubteam" value={primary} />}
              {chosen.map((s) => (
                <span key={slotKey(s)}>
                  <input type="hidden" name="slot" value={slotKey(s)} />
                  <input type="hidden" name={`st-${slotKey(s)}`} value={s.subteamId} />
                </span>
              ))}
            </ActionForm>
          )}
        </section>
      )}
      <Link href={`${backHref}?week=${iso(from)}`} className="inline-block text-sm text-primary underline">
        Back to the week
      </Link>
    </div>
  );
}
