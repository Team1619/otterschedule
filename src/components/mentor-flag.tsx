import { MentorSeats } from "@/components/m3";

/**
 * A shift's mentor state for the views that may show it (see canSeeMentorFlag): the mentor
 * seats, always. When the shift is short of its minimum they carry data-testid="mentor-flag"
 * and turn to the error color, on every view of the shift. Open shifts only.
 */
export function MentorFlag({ mentors, min, compact = false }: { mentors: number; min: number; compact?: boolean }) {
  return (
    <MentorSeats
      mentors={mentors}
      min={min}
      variant={compact ? "compact" : "full"}
      testId={mentors < min ? "mentor-flag" : "mentor-seats"}
    />
  );
}
