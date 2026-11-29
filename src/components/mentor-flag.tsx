/**
 * The two-mentor flag: red on every view of a shift with fewer than the minimum
 * mentors signed up. Never hidden. Work shifts only.
 */
export function MentorFlag({ mentors, min, compact = false }: { mentors: number; min: number; compact?: boolean }) {
  if (mentors >= min) return null;
  const text = mentors === 0 ? "No mentors" : `${mentors} mentor${mentors === 1 ? "" : "s"}`;
  return (
    <span
      data-testid="mentor-flag"
      title={`Fewer than ${min} mentors signed up`}
      className="inline-flex items-center gap-1 rounded bg-danger px-1.5 py-0.5 text-xs font-semibold text-white"
    >
      <span aria-hidden>⚠</span>
      {compact ? mentors : `${text} (needs ${min})`}
    </span>
  );
}
