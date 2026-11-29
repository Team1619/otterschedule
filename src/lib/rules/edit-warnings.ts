/**
 * The warning a planner sees before saving an edit: every rule the edit newly breaks or makes worse, for
 * the person's affected weeks and the affected shifts. Rules warn; they never block.
 */
import { twoMentorWarning } from "./two-mentors";
import type { RuleShift, RuleSignup, Thresholds, Warning } from "./types";
import { checkWeek, weekOf, type WeeklyPerson } from "./weekly";

const key = (w: Warning) => `${w.rule}:${w.scope}`;

export function warningsForEdit(input: {
  person: WeeklyPerson;
  shifts: RuleShift[];
  before: RuleSignup[];
  after: RuleSignup[];
  affectedShiftIds: string[];
  thresholds: Thresholds;
}): Warning[] {
  const { person, shifts, before, after, affectedShiftIds, thresholds } = input;
  const affected = shifts.filter((s) => affectedShiftIds.includes(s.id));
  const weeks = [...new Set(affected.map((s) => weekOf(s.localDate)))];

  const evaluate = (signups: RuleSignup[]) => [
    ...weeks.flatMap((w) => checkWeek(person, w, shifts, signups, thresholds).warnings),
    ...affected.map((s) => twoMentorWarning(s, signups, thresholds)).filter((w): w is Warning => w !== null),
  ];
  // "Breaks a rule" means newly broken, or already broken and now worse: dropping the last
  // mentor from a shift that had one must warn, even though the shift was short before.
  const already = new Map(evaluate(before).map((w) => [key(w), w.shortBy]));
  return evaluate(after).filter((w) => !already.has(key(w)) || w.shortBy > already.get(key(w))!);
}
