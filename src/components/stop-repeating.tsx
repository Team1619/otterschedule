import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Banner, Button, Checkbox, EmptyState, Icon, LinkButton, Radio, TextField } from "@/components/m3";
import { UndoRun } from "@/components/repeat-notices";
import { stopRepeating } from "@/app/(app)/my-shifts/actions";
import { plannerStopRepeat } from "@/app/(app)/planner/people/actions";
import { iso } from "@/lib/calendar/weeks";
import { prisma } from "@/lib/db";
import { formatLongDate, parseDateOnly } from "@/lib/dates";
import { allSlots, slotKey } from "@/lib/signups/repeat";
import { REASON_LABEL } from "@/lib/signups/policy";
import { lastUndoableRun, previewStop, stopSlotCounts } from "@/lib/signups/service";
import { parseSlotKeys } from "@/lib/signups/slot-params";
import { cn } from "@/lib/utils";

type Params = Record<string, string | string[] | undefined>;

const plural = (n: number) => `${n} ${n === 1 ? "shift" : "shifts"}`;

/** Add or Stop: the two halves of Repeat weekly, as links so each is its own page. */
export function RepeatModeSwitch({ basePath, stop }: { basePath: string; stop: boolean }) {
  const options = [
    { href: basePath, label: "Add weekly shifts", current: !stop },
    { href: `${basePath}?action=stop`, label: "Stop repeating", current: stop },
  ];
  return (
    <nav className="inline-flex" aria-label="Repeat weekly" data-testid="repeat-mode">
      {options.map((o, i) => (
        <Link
          key={o.label}
          href={o.href}
          aria-current={o.current ? "page" : undefined}
          className={cn(
            "state-layer focus-ring inline-flex h-10 items-center justify-center gap-2 border border-outline px-4 text-label-l text-on-surface",
            i === 0 ? "rounded-l-shape-full" : "-ml-px rounded-r-shape-full",
            o.current && "bg-secondary-container text-on-secondary-container",
          )}
        >
          {o.current && <Icon name="check" size={18} />}
          {o.label}
        </Link>
      ))}
    </nav>
  );
}

/** On Repeat weekly: the person's last run, with Undo, while it still has shifts to remove. */
export async function LastRun({ personId, seasonId, mode }: { personId: string; seasonId: string; mode: "self" | "planner" }) {
  const run = await lastUndoableRun(personId, seasonId);
  if (!run) return null;
  return (
    <Banner
      tone="info"
      testId="last-run"
      title="Added by mistake?"
      action={<UndoRun runId={run.id} personId={personId} count={run.count} mode={mode} />}
    >
      The last Repeat weekly, on {run.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, still has{" "}
      {plural(run.count)} that can be undone.
    </Banner>
  );
}

/**
 * Stop repeating: pick weekly shifts, preview, then drop every upcoming signup on them. Open to
 * the person after the signup deadline too, when a reason is asked and the leads are told once
 * per subteam. Warns about shifts it would leave short of mentors; never blocks.
 */
export async function StopRepeating({
  person,
  season,
  params,
  mode,
  basePath,
  backHref,
}: {
  person: { id: string; kind: string };
  season: { id: string };
  params: Params;
  mode: "self" | "planner";
  basePath: string;
  backHref: string;
}) {
  const now = new Date();
  const [templates, upcoming, counts] = await Promise.all([
    prisma.shiftTemplate.findMany({ where: { seasonId: season.id } }),
    prisma.shift.findMany({
      where: { seasonId: season.id, templateId: { not: null }, startsAt: { gt: now } },
      select: { templateId: true, localDate: true, status: true, startLocal: true, endLocal: true },
    }),
    stopSlotCounts(person.id, season.id, now),
  ]);
  const slots = allSlots(
    templates,
    upcoming.map((s) => ({ ...s, localDate: iso(s.localDate) })),
  ).filter((s) => (counts.get(slotKey(s)) ?? 0) > 0);

  const one = (k: string) => {
    const v = params[k];
    return typeof v === "string" ? v : Array.isArray(v) ? (v[0] ?? null) : null;
  };
  const chosenValues = ([] as string[]).concat(params.slot ?? []);
  const previewing = one("step") === "preview";
  const ticked = new Set(chosenValues);
  const chosen = previewing ? parseSlotKeys(chosenValues) : [];
  const plan = chosen.length ? await previewStop(person.id, season.id, chosen, now) : null;
  const you = mode === "self" ? "you" : "they";

  if (slots.length === 0) {
    return (
      <EmptyState icon="event_busy" title="No weekly shifts coming up">
        <p data-testid="stop-empty">Nothing to stop: {you} have no upcoming signups on weekly shifts.</p>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      <form method="get" action={basePath} className="space-y-4" data-testid="stop-pick">
        <input type="hidden" name="action" value="stop" />
        <input type="hidden" name="step" value="preview" />
        <p className="max-w-prose text-body-m text-on-surface-variant">
          Tick the weekly shifts {you} no longer come to. Every upcoming signup on them is dropped, however it was
          added. Shifts already under way and other shifts stay as they are.
        </p>
        <fieldset className="rounded-shape-md border border-outline-variant p-2">
          <legend className="px-2 text-title-s text-on-surface">Stop coming to</legend>
          <div className="divide-y divide-outline-variant">
            {slots.map((s) => (
              <Checkbox key={slotKey(s)} name="slot" value={slotKey(s)} defaultChecked={ticked.has(slotKey(s))} className="px-2 py-2">
                <span className="flex flex-col">
                  <span>{s.name}</span>
                  <span className="text-body-m text-on-surface-variant" data-testid="slot-count">
                    {s.times} · {plural(counts.get(slotKey(s)) ?? 0)} coming up
                  </span>
                </span>
              </Checkbox>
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
          data-testid="stop-preview"
        >
          <h2 className="text-title-m text-on-surface">
            {plan.toDrop.length === 0
              ? "Nothing to drop."
              : `Drops ${plural(plan.toDrop.length)}, ${formatLongDate(parseDateOnly(plan.toDrop[0].localDate))} to ${formatLongDate(parseDateOnly(plan.toDrop.at(-1)!.localDate))}`}
          </h2>
          {plan.bySlot.length > 0 && (
            <ul className="space-y-2 text-body-m" data-testid="will-drop" aria-label="Will be dropped">
              {plan.bySlot.map((b) => (
                <li key={b.slotKey}>
                  <span className="text-on-surface">
                    {b.slot}: {plural(b.count)}
                  </span>
                  <span className="block text-on-surface-variant">{b.times}</span>
                </li>
              ))}
            </ul>
          )}
          {plan.short.length > 0 && (
            <Banner tone="warning" title={`${plural(plan.short.length)} would be short of mentors`} testId="stop-mentor-short">
              <ul className="space-y-1">
                {plan.short.map((s) => (
                  <li key={s.shiftId}>
                    {formatLongDate(parseDateOnly(s.localDate))}: {s.mentors} {s.mentors === 1 ? "mentor" : "mentors"} left (needs {s.min})
                  </li>
                ))}
              </ul>
              {plan.late && <p className="pt-1">Planners are told about each one.</p>}
            </Banner>
          )}
          {plan.toDrop.length > 0 && (
            <ActionForm
              action={mode === "planner" ? plannerStopRepeat : stopRepeating}
              submitLabel={`Drop ${plural(plan.toDrop.length)}`}
              submitVariant="danger"
              submitIcon="event_busy"
              testId="stop-apply"
              confirm={{
                title: `Drop ${plural(plan.toDrop.length)}?`,
                body: plan.late
                  ? "Each one is recorded as a drop, and the subteam's leads get one message about them."
                  : "Each one is recorded as a drop. Nobody is notified before the signup deadline.",
                confirmLabel: `Drop ${plural(plan.toDrop.length)}`,
              }}
            >
              {mode === "planner" && <input type="hidden" name="personId" value={person.id} />}
              {chosen.map((s) => (
                <input key={slotKey(s)} type="hidden" name="slot" value={slotKey(s)} />
              ))}
              {plan.late && (
                <>
                  <fieldset>
                    <legend className="text-title-s text-on-surface">Reason, for all of them (required)</legend>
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
                    supportingText={mode === "planner" ? undefined : "Only you, mentors and planners see this."}
                  />
                  <p className="text-body-s text-on-surface-variant">
                    The subteam&apos;s leads are told once, in its Slack channel, with the dates but not the reason.
                  </p>
                </>
              )}
            </ActionForm>
          )}
        </section>
      )}
      <LinkButton href={backHref} variant="text" icon="arrow_back" className="-ml-3">
        Back to the week
      </LinkButton>
    </div>
  );
}
