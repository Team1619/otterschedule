import { cn } from "@/lib/utils";
import { Icon } from "./icon";

export interface Seats {
  /** Mentor seats taken, up to the minimum. */
  filled: number;
  /** Seats still open below the minimum. */
  open: number;
  /** Mentors beyond the minimum. */
  extra: number;
  short: boolean;
}

/** How a shift's mentors fill its minimum. Pure. */
export function seatsOf(mentors: number, min: number): Seats {
  const m = Math.max(0, Math.floor(mentors));
  const need = Math.max(0, Math.floor(min));
  return { filled: Math.min(m, need), open: Math.max(0, need - m), extra: Math.max(0, m - need), short: m < need };
}

/** The words the seats stand for, for screen readers and the full variant. */
export function seatsText(mentors: number, min: number): string {
  const s = seatsOf(mentors, min);
  const of = `${mentors} of ${min} mentor${min === 1 ? "" : "s"}`;
  return s.short ? `${of}: needs ${s.open} more` : of;
}

/**
 * OtterSchedule's signature: a shift's mentor minimum drawn as seats. One seat per required
 * mentor, filled for each mentor signed up, open (dashed) for each still needed; extra
 * mentors show as "+n" when compact. Short of the minimum, the whole group turns to the
 * error color, so the safety rule reads at a glance on every view of a shift. Never color
 * alone: the `full` variant prints the count, and `compact` carries it for screen readers.
 */
export function MentorSeats({
  mentors,
  min,
  variant = "full",
  testId = "mentor-seats",
  className,
}: {
  mentors: number;
  min: number;
  variant?: "full" | "compact";
  testId?: string;
  className?: string;
}) {
  const s = seatsOf(mentors, min);
  const text = seatsText(mentors, min);
  const size = variant === "compact" ? "size-4 rounded-[5px]" : "size-6 rounded-shape-sm";
  const iconSize = variant === "compact" ? 18 : 20;
  return (
    <span
      data-testid={testId}
      data-short={s.short ? "" : undefined}
      title={variant === "compact" ? text : undefined}
      className={cn(
        "inline-flex items-center gap-1 rounded-shape-sm align-middle",
        variant === "full" && "py-1 pr-2 pl-1",
        variant === "full" && (s.short ? "bg-error-container text-on-error-container" : "bg-surface-container-high text-on-surface-variant"),
        className,
      )}
    >
      <span aria-hidden className="inline-flex gap-0.5">
        {Array.from({ length: s.filled }, (_, i) => (
          <span key={`f${i}`} className={cn(size, "inline-grid place-items-center", s.short ? "bg-error text-on-error" : "bg-primary text-on-primary")}>
            {variant === "full" && <Icon name="person" filled size={iconSize} />}
          </span>
        ))}
        {Array.from({ length: s.open }, (_, i) => (
          <span key={`o${i}`} className={cn(size, "border-2 border-dashed border-error")} />
        ))}
      </span>
      {variant === "compact" && s.extra > 0 && (
        <span aria-hidden className="text-label-m text-on-surface-variant" data-numeric>
          +{s.extra}
        </span>
      )}
      {variant === "full" ? (
        <span className="text-label-m" data-numeric>
          {s.short ? (
            <>
              <Icon name="warning" size={18} className="-mt-0.5 mr-0.5 inline" />
              Needs {s.open} mentor{s.open === 1 ? "" : "s"}
            </>
          ) : (
            `${mentors} mentor${mentors === 1 ? "" : "s"}`
          )}
          <span className="sr-only">. {text}</span>
        </span>
      ) : (
        <span className="sr-only">{text}</span>
      )}
    </span>
  );
}
