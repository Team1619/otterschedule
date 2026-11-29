import { targetLevel, type MemberTargets, type TargetLevel } from "@/lib/rules/targets";
import { cn } from "@/lib/utils";

const STYLE: Record<TargetLevel, string> = {
  BELOW_MIN: "bg-amber-500/25 text-foreground",
  PLAIN: "bg-muted text-foreground",
  GOAL: "bg-emerald-600/20 text-foreground",
  OPTIMAL: "bg-emerald-600/45 text-foreground font-semibold",
};
const TITLE: Record<TargetLevel, string> = {
  BELOW_MIN: "below the minimum",
  PLAIN: "at or above the minimum",
  GOAL: "at the goal",
  OPTIMAL: "at optimal or above",
};

/**
 * A core subteam's member count on the Coverage tab: amber below the
 * minimum, plain up to the goal, green at the goal, stronger green at optimal or above.
 */
export function TargetCount({ name, members, targets }: { name: string; members: number; targets: MemberTargets }) {
  const level = targetLevel(members, targets)!;
  return (
    <span
      className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-xs", STYLE[level])}
      title={`${name}: ${members} ${members === 1 ? "member" : "members"}, ${TITLE[level]} (minimum ${targets.min}, goal ${targets.goal}, optimal ${targets.optimal})`}
      data-testid="target-count"
      data-level={level}
      data-subteam={name}
    >
      {name} {members}
    </span>
  );
}
