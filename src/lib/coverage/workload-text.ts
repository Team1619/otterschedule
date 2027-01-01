import { shortDate } from "@/lib/coverage/by-week";
import { limitsFor, type BurnoutLimits, type Run, type WorkWeek } from "@/lib/rules/workload";

/** "12 days in a row from Mon, Jan 18". */
export const runText = (r: Run) => `${r.days} days in a row from ${shortDate(r.from)}`;

/** The longest run, the earliest when several are. */
export const longestRun = (runs: Run[]): Run | undefined => [...runs].sort((a, b) => b.days - a.days)[0];

/**
 * What counts as too much, in words: "over 7 shifts in a week, or 6 or more days in a row", and
 * the mentors' limits after it when the viewer sees mentors and theirs differ. Null when every
 * limit is off.
 */
export function limitsText(t: BurnoutLimits, withMentors: boolean): string | null {
  const words = (kind: "MEMBER" | "MENTOR") => {
    const { max, run } = limitsFor(kind, t);
    return [max < Infinity ? `over ${max} shifts in a week` : null, run < Infinity ? `${run} or more days in a row` : null].filter(Boolean).join(", or ");
  };
  const members = words("MEMBER");
  const mentors = words("MENTOR");
  if (!withMentors || mentors === members) return members || null;
  return `${members || "no limit"} for members; ${mentors || "no limit"} for mentors`;
}

/** Someone's warnings in one line, or null: "3 weeks over 7 shifts · 12 days in a row from Mon, Jan 18". */
export function warningText({ overWeeks, longRuns }: { overWeeks: WorkWeek[]; longRuns: Run[] }, max: number): string | null {
  const longest = longestRun(longRuns);
  return (
    [
      overWeeks.length ? `${overWeeks.length} ${overWeeks.length === 1 ? "week" : "weeks"} over ${max} shifts` : null,
      longest ? runText(longest) : null,
    ]
      .filter(Boolean)
      .join(" · ") || null
  );
}
