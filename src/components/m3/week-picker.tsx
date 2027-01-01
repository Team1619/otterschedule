"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  clamp,
  dayName,
  inBounds,
  MOVE_KEYS,
  monthName,
  monthOf,
  moveFocus,
  pickerGrid,
  pickerMonths,
  startDay,
  weekOfDate,
  type Bounds,
  type MoveKey,
} from "@/lib/calendar/date-picker";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Icon } from "./icon";
import { IconButton } from "./icon-button";

const WEEKDAYS = [
  ["M", "Monday"],
  ["T", "Tuesday"],
  ["W", "Wednesday"],
  ["T", "Thursday"],
  ["F", "Friday"],
  ["S", "Saturday"],
  ["S", "Sunday"],
] as const;

const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
};

/**
 * M3 date picker that picks a week: the label of the week shown opens a month grid, and any day
 * goes to its week (`${hrefPrefix}<Monday>`). Modal on phones; docked under the label from
 * 600px. Days outside `bounds` are disabled; today, the week shown and the `marked` days
 * (signed up) are marked. Arrow keys, Home and End, Page Up and Page Down move between days;
 * Escape closes.
 */
export function WeekPicker({
  label,
  week,
  bounds,
  today,
  marked,
  hrefPrefix,
}: {
  /** The trigger's text, such as "Jan 4 – Jan 10". */
  label: string;
  /** The Monday of the week shown (YYYY-MM-DD). */
  week: string;
  bounds: Bounds;
  today: string;
  /** Days the person is signed up for. */
  marked: string[];
  hrefPrefix: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [docked, setDocked] = useState(false);
  const [focus, setFocus] = useState(() => startDay(week, bounds));
  const [month, setMonth] = useState(() => monthOf(startDay(week, bounds)));
  const [choosingMonth, setChoosingMonth] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLTableElement>(null);
  // Move DOM focus to the focused day only after a keyboard move or on opening, never after a
  // click on the month arrows (focus stays on the arrow).
  const focusDay = useRef(false);
  const titleId = useId();
  const monthId = useId();
  const mine = new Set(marked);
  const months = pickerMonths(bounds);

  function show() {
    const start = startDay(week, bounds);
    setFocus(start);
    setMonth(monthOf(start));
    setChoosingMonth(false);
    setDocked(window.matchMedia("(min-width: 600px)").matches);
    focusDay.current = true;
    setOpen(true);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function pick(day: string) {
    setOpen(false);
    router.push(`${hrefPrefix}${weekOfDate(day)}`);
  }

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      if (docked) d.show();
      else d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open, docked]);

  // Docked, it is not modal: a click outside closes it.
  useEffect(() => {
    if (!open || !docked) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!dialog.current?.contains(t) && !trigger.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, docked]);

  useEffect(() => {
    if (!open || choosingMonth || !focusDay.current) return;
    focusDay.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`button[data-day="${focus}"]`)?.focus();
  }, [open, choosingMonth, focus, month]);

  function goMonth(next: string) {
    setMonth(next);
    setFocus(clamp(next, bounds));
  }

  function onGridKey(e: React.KeyboardEvent) {
    if (!MOVE_KEYS.includes(e.key)) return;
    e.preventDefault();
    const next = moveFocus(focus, e.key as MoveKey, bounds);
    focusDay.current = true;
    setFocus(next);
    setMonth(monthOf(next));
  }

  const rows = pickerGrid(month);
  const first = months[0];
  const last = months.at(-1)!;

  return (
    <span className="relative inline-flex">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}, choose a week`}
        onClick={() => (open ? close() : show())}
        className="state-layer touch-target focus-ring inline-flex h-10 items-center gap-1 rounded-shape-full pr-2 pl-4 text-title-m text-on-surface"
        data-testid="week-picker"
      >
        <span className="whitespace-nowrap" data-testid="week-label">{label}</span>
        <Icon name="arrow_drop_down" className={cn("transition-transform duration-150", open && "rotate-180")} />
      </button>

      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        data-testid="week-picker-dialog"
        data-docked={docked ? "true" : undefined}
        onClose={() => setOpen(false)}
        onKeyDown={(e) => {
          // A docked (non-modal) dialog does not close on Escape by itself.
          if (e.key === "Escape") {
            e.preventDefault();
            close();
          }
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && !docked) close(); // a click on the scrim
        }}
        className={cn(
          "w-[min(22.5rem,calc(100vw-2rem))] bg-surface-container-high p-0 pb-2 text-on-surface",
          docked
            ? "absolute top-full left-1/2 z-40 m-0 mt-1 -translate-x-1/2 rounded-shape-lg shadow-elevation-3"
            : "m-auto rounded-shape-xl shadow-elevation-3 backdrop:bg-scrim/32",
        )}
      >
        {open && (
          <>
            <div className={cn("px-6 pt-4", !docked && "border-b border-outline-variant pb-3")}>
              <h2 id={titleId} className={docked ? "sr-only" : "text-label-l text-on-surface-variant"}>
                Choose a week
              </h2>
              {!docked && <p className="pt-6 text-headline-s text-on-surface">{label}</p>}
            </div>

            <div className="flex items-center justify-between px-3 pt-2">
              <button
                type="button"
                id={monthId}
                aria-expanded={choosingMonth}
                aria-label={`${monthName(month)}, choose a month`}
                onClick={() => setChoosingMonth((c) => !c)}
                className="state-layer focus-ring inline-flex h-10 items-center gap-1 rounded-shape-full pr-2 pl-3 text-label-l text-on-surface-variant"
                data-testid="picker-month"
              >
                {monthName(month)}
                <Icon name="arrow_drop_down" size={20} className={cn(choosingMonth && "rotate-180")} />
              </button>
              {!choosingMonth && (
                <span className="flex">
                  <IconButton icon="chevron_left" label="Previous month" disabled={month <= first} onClick={() => goMonth(shiftMonth(month, -1))} />
                  <IconButton icon="chevron_right" label="Next month" disabled={month >= last} onClick={() => goMonth(shiftMonth(month, 1))} />
                </span>
              )}
            </div>

            {choosingMonth ? (
              <ul className="max-h-72 overflow-y-auto py-2" aria-label="Months of the season" data-testid="picker-months">
                {months.map((m) => (
                  <li key={m}>
                    <button
                      type="button"
                      aria-current={m === month ? "true" : undefined}
                      onClick={() => {
                        goMonth(m);
                        setChoosingMonth(false);
                        focusDay.current = true;
                      }}
                      className={cn(
                        "state-layer focus-ring flex h-12 w-full items-center gap-3 px-4 text-left text-body-l text-on-surface",
                        m === month && "bg-secondary-container text-on-secondary-container",
                      )}
                    >
                      <Icon name="check" size={20} className={m === month ? "" : "invisible"} />
                      {monthName(m)}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <table ref={grid} role="grid" aria-labelledby={monthId} className="mx-auto mt-1 border-separate border-spacing-y-1" onKeyDown={onGridKey}>
                <thead>
                  <tr>
                    {WEEKDAYS.map(([short, long], i) => (
                      <th key={i} scope="col" abbr={long} className="size-12 text-body-l font-normal text-on-surface">
                        <span aria-hidden>{short}</span>
                        <span className="sr-only">{long}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, r) => {
                    const shown = row.some((day) => day && weekOfDate(day) === week);
                    return (
                      <tr key={r} data-shown-week={shown ? "true" : undefined}>
                        {row.map((day, c) => {
                          // The week shown is one band: round only its ends.
                          const band = shown && cn("bg-secondary-container", c === 0 && "rounded-l-shape-full", c === 6 && "rounded-r-shape-full");
                          if (!day) return <td key={c} className={cn("size-12", band)} />;
                          const outside = !inBounds(day, bounds);
                          const marks = { signedUp: mine.has(day), today: day === today, selectedWeek: shown, outside };
                          const text = Number(day.slice(8));
                          return (
                            <td key={day} role="gridcell" className={cn("size-12 p-0 text-center", band)}>
                              {outside ? (
                                <span
                                  aria-disabled="true"
                                  aria-label={dayName(day, marks)}
                                  data-day={day}
                                  className="inline-grid size-10 place-items-center text-body-l text-on-surface/38"
                                >
                                  {text}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  data-day={day}
                                  data-marked={marks.signedUp ? "true" : undefined}
                                  aria-label={dayName(day, marks)}
                                  aria-current={marks.today ? "date" : undefined}
                                  tabIndex={day === focus ? 0 : -1}
                                  onFocus={() => setFocus(day)}
                                  onClick={() => pick(day)}
                                  className={cn(
                                    "state-layer focus-ring relative inline-grid size-10 place-items-center rounded-shape-full text-body-l",
                                    shown ? "text-on-secondary-container" : "text-on-surface",
                                    marks.today && "border border-primary text-primary",
                                  )}
                                >
                                  {text}
                                  {marks.signedUp && <span aria-hidden className="absolute bottom-1 size-1 rounded-shape-full bg-primary" />}
                                </button>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            <div className="flex items-center justify-between gap-2 px-6 pt-2">
              <p className="flex items-center gap-2 text-body-s text-on-surface-variant">
                <span aria-hidden className="size-1.5 rounded-shape-full bg-primary" /> Signed up
              </p>
              <Button variant="text" onClick={close}>
                Cancel
              </Button>
            </div>
          </>
        )}
      </dialog>
    </span>
  );
}
