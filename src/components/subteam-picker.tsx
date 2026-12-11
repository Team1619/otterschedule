import { FilterChip } from "@/components/m3";
import { cn } from "@/lib/utils";

/**
 * Which of the person's subteams a signup is for: one chip each, more than one allowed (someone
 * can work for two subteams in one meeting). Goes inside a form; every checked chip is sent as
 * `name`. For someone on one subteam, a hidden field instead.
 */
export function SubteamPicker({
  subteams,
  picked,
  name = "subteamId",
  legend = "Subteams",
  className,
  atCap = [],
  chipClassName,
}: {
  subteams: { id: string; name: string }[];
  picked: string[];
  name?: string;
  legend?: string;
  className?: string;
  /** Subteams already at their member cap on this shift, marked on the chip. */
  atCap?: string[];
  /** For chips on a colored card, where the checked chip's own color would not show. */
  chipClassName?: string;
}) {
  if (subteams.length === 1) return <input type="hidden" name={name} value={subteams[0].id} />;
  return (
    <fieldset className={cn("space-y-2", className)} data-testid="subteam-picker">
      <legend className="text-label-l text-on-surface-variant">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {subteams.map((t) => (
          <FilterChip key={t.id} name={name} value={t.id} defaultChecked={picked.includes(t.id)} className={chipClassName}>
            {t.name}
            {atCap.includes(t.id) ? " (at cap)" : ""}
          </FilterChip>
        ))}
      </div>
    </fieldset>
  );
}
