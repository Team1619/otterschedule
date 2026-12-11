import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Banner, Button, Checkbox, Disclosure, LinkButton } from "@/components/m3";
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
import { SubteamPicker } from "@/components/subteam-picker";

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
  season: { id: string; endDate: Date; minMentorsPerShift: number; minShiftsPerWeek: number; leadMinShiftsPerWeek: number; maxShiftsPerWeek: number; requiredWeekdays: number[]; minCalendarShiftsForWeeklyCheck: number };
  from: Date;
  params: Params;
  mode: "self" | "planner";
  basePath: string;
  backHref: string;
}) {
  const [templates, upcoming] = await Promise.all([
    prisma.shiftTemplate.findMany({ where: { seasonId: season.id } }),
    prisma.shift.findMany({
      where: { seasonId: season.id, templateId: { not: null }, localDate: { gte: from } },
      select: { templateId: true, localDate: true, status: true, startLocal: true, endLocal: true },
    }),
  ]);
  const slots = allSlots(
    templates,
    upcoming.map((s) => ({ ...s, localDate: iso(s.localDate) })),
  );
  const subteams = person.memberships.map((m) => m.subteam);
  const primary = person.memberships.find((m) => m.isPrimary)?.subteam.id ?? subteams[0]?.id ?? "";

  const one = (k: string) => {
    const v = params[k];
    return typeof v === "string" ? v : Array.isArray(v) ? v[0] ?? null : null;
  };
  const all = (k: string) => ([] as string[]).concat(params[k] ?? []);
  const chosenValues = ([] as string[]).concat(params.slot ?? []);
  const previewing = one("step") === "preview";

  // Nothing is pre-ticked: kickoff week has only weekend shifts.
  const ticked = new Set(chosenValues);

  const chosen = previewing ? parseSlots(all, chosenValues) : [];
  const plan = previewing && chosen.length ? await previewRepeat(person.id, season.id, chosen, iso(from)) : null;

  // Weeks that would still break a weekly rule after adding (members only).
  let brokenWeeks: { week: string; messages: string[] }[] = [];
  if (plan && person.kind === "MEMBER") {
    const shifts = await prisma.shift.findMany({ where: { seasonId: season.id, localDate: { gte: from } } });
    const mine = await prisma.signup.findMany({ where: { personId: person.id, shiftId: { in: shifts.map((s) => s.id) } } });
    const ruleShifts = shifts.map((s) => ({ id: s.id, localDate: iso(s.localDate), status: s.status }));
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
    const picked = all(`st-${key}`);
    return subteams.length > 1 ? (
      <SubteamPicker subteams={subteams} name={`st-${key}`} picked={picked.length ? picked : [primary]} className="w-full medium:w-auto" />
    ) : null;
  };

  return (
    <div className="space-y-6">
      <form method="get" action={basePath} className="space-y-4" data-testid="repeat-pick">
        <input type="hidden" name="step" value="preview" />
        <input type="hidden" name="from" value={iso(from)} />
        {subteams.length === 1 && <input type="hidden" name="defaultSubteam" value={primary} />}
        <p className="max-w-prose text-body-m text-on-surface-variant">
          Tick the shifts you come to every week. They are added for the whole season, from kickoff to the last
          meeting; shifts that have already started are left alone. Holidays and spring break run a different schedule,
          so they are not filled; add those by hand. Nothing is dropped.
        </p>
        <fieldset className="rounded-shape-md border border-outline-variant p-2">
          <legend className="px-2 text-title-s text-on-surface">Every week, I come to</legend>
          <div className="divide-y divide-outline-variant">
            {slots.map((s) => (
              <div key={slotKey(s)} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-1">
                <Checkbox name="slot" value={slotKey(s)} defaultChecked={ticked.has(slotKey(s))} className="flex-1 py-1">
                  <span className="flex flex-col">
                    <span>{s.name}</span>
                    <span className="text-body-m text-on-surface-variant" data-testid="slot-times">
                      {s.times}
                      {s.otherTimes > 0 && ` · other times on ${s.otherTimes} ${s.otherTimes === 1 ? "date" : "dates"}`}
                    </span>
                  </span>
                </Checkbox>
                {slotFields(s)}
              </div>
            ))}
          </div>
        </fieldset>
        <Button type="submit" variant="tonal" icon="search">
          Preview
        </Button>
      </form>

      {previewing && !plan && (
        <Banner tone="warning" role="alert">
          Pick at least one weekly shift.
        </Banner>
      )}

      {plan && (
        <section
          className="space-y-4 rounded-shape-lg bg-surface-container-low p-4 [--field-bg:var(--md-sys-color-surface-container-low)]"
          data-testid="repeat-preview"
        >
          <h2 className="text-title-m text-on-surface">
            {plan.toAdd.length === 0
              ? "Nothing to add."
              : `Adds ${plan.toAdd.length} shifts, ${formatLongDate(parseDateOnly(plan.toAdd[0].localDate))} to ${formatLongDate(parseDateOnly(plan.toAdd.at(-1)!.localDate))}`}
          </h2>
          {plan.bySlot.length > 0 && (
            <ul className="space-y-2 text-body-m" data-testid="will-add" aria-label="Will be added">
              {plan.bySlot.map((b) => (
                <li key={b.slotKey}>
                  <span className="text-on-surface">
                    {b.slot}: {b.count} {b.count === 1 ? "shift" : "shifts"}
                  </span>
                  <span className="block text-on-surface-variant">
                    {b.times}
                    {b.otherTimes.length > 0 &&
                      `; other times on ${b.otherTimes.map((o) => `${formatLongDate(parseDateOnly(o.localDate))} (${o.times})`).join(", ")}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {plan.alreadySignedUp > 0 && (
            <p className="text-body-m text-on-surface-variant">{plan.alreadySignedUp} you already have stay as they are.</p>
          )}
          {plan.notFilled.length > 0 && (
            <Disclosure
              summary={`Not filled (${plan.notFilled.length})`}
              icon="event_busy"
              open={plan.notFilled.some((n) => n.why === "HOLIDAY_SCHEDULE")}
            >
              <ul className="space-y-1 text-body-m" data-testid="not-filled">
                {plan.notFilled.map((n) => (
                  <li key={`${n.localDate}-${n.slot}`}>
                    {formatLongDate(parseDateOnly(n.localDate))}, {n.slot}, {n.times}: {WHY[n.why]}
                    {n.label ? ` (${n.label})` : ""}
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
          {plan.overCap.length > 0 && (
            <Disclosure summary={`Over a subteam's cap (${plan.overCap.length}): added anyway`} icon="warning" data-testid="over-cap">
              <ul className="space-y-1 text-body-m">
                {plan.overCap.map((o) => (
                  <li key={o.shiftId}>
                    {formatLongDate(parseDateOnly(o.localDate))}: {o.subteamName} already has {o.members} members
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
          {brokenWeeks.length > 0 && (
            <Banner tone="warning" title="Weeks that will still need adjusting" testId="weeks-still-short">
              <ul className="space-y-1">
                {brokenWeeks.map((w) => (
                  <li key={w.week}>
                    <Link href={`${backHref}?week=${w.week}`} className="underline">
                      Week of {formatLongDate(parseDateOnly(w.week))}
                    </Link>
                    : {w.messages.join(" ")}
                  </li>
                ))}
              </ul>
            </Banner>
          )}
          {plan.toAdd.length > 0 && (
            <ActionForm
              action={mode === "planner" ? plannerRepeat : repeatWeekly}
              submitLabel={`Add ${plan.toAdd.length} shifts`}
              submitIcon="add"
              testId="repeat-apply"
            >
              {mode === "planner" && <input type="hidden" name="personId" value={person.id} />}
              <input type="hidden" name="from" value={iso(from)} />
              {subteams.length === 1 && <input type="hidden" name="defaultSubteam" value={primary} />}
              {chosen.map((s) => (
                <span key={slotKey(s)}>
                  <input type="hidden" name="slot" value={slotKey(s)} />
                  {s.subteamIds.map((id) => (
                    <input key={id} type="hidden" name={`st-${slotKey(s)}`} value={id} />
                  ))}
                </span>
              ))}
            </ActionForm>
          )}
        </section>
      )}
      <LinkButton href={`${backHref}?week=${iso(from)}`} variant="text" icon="arrow_back" className="-ml-3">
        Back to the week
      </LinkButton>
    </div>
  );
}
