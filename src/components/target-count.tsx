import { targetLevel, type MemberTargets, type TargetLevel } from "@/lib/rules/targets";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/m3/icon";

const STYLE: Record<TargetLevel, string> = {
  BELOW_MIN: "bg-warning-container text-on-warning-container",
  PLAIN: "bg-surface-container-high text-on-surface-variant",
  GOAL: "bg-success-container text-on-success-container",
  OPTIMAL: "bg-success text-on-success",
};
const TITLE: Record<TargetLevel, string> = {
  BELOW_MIN: "below the minimum",
  PLAIN: "at or above the minimum",
  GOAL: "at the goal",
  OPTIMAL: "at optimal or above",
};

/**
 * A core subteam's member count on the Coverage tab: warning below the minimum, plain up to
 * the goal, success at the goal, strong success at optimal or above. The level is also in
 * words for screen readers, never color alone.
 */
export function TargetCount({ name, members, targets }: { name: string; members: number; targets: MemberTargets }) {
  const level = targetLevel(members, targets)!;
  const title = `${name}: ${members} ${members === 1 ? "member" : "members"}, ${TITLE[level]} (minimum ${targets.min}, goal ${targets.goal}, optimal ${targets.optimal})`;
  return (
    <span
      className={cn("inline-flex h-8 items-center gap-1 rounded-shape-sm px-2 text-label-m whitespace-nowrap", STYLE[level])}
      title={title}
      data-testid="target-count"
      data-level={level}
      data-subteam={name}
    >
      {level === "BELOW_MIN" && <Icon name="warning" size={18} className="-ml-0.5" />}
      {(level === "GOAL" || level === "OPTIMAL") && <Icon name="check" size={18} className="-ml-0.5" />}
      {name} <span data-numeric>{members}</span>
      <span className="sr-only">, {TITLE[level]}</span>
    </span>
  );
}
