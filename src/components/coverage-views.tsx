import Link from "next/link";
import { Icon } from "@/components/m3";
import { canViewWorkload, type Viewer } from "@/lib/permissions";
import { cn } from "@/lib/utils";

/**
 * Coverage's views: shift by shift and everyone coming on one day; and, only for those who may
 * see other people's seasons, who carries the work from shift to shift and how heavy people's
 * weeks are. Keeps the subteam filter.
 */
export function CoverageViews({ viewer, view, date, subteam }: { viewer: Viewer; view: "shift" | "day" | "handoffs" | "workload"; date?: string; subteam?: string }) {
  const query = (o: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => !!e[1])).toString();
    return q ? `?${q}` : "";
  };
  const views = [
    { key: "shift", label: "By shift", href: `/coverage${query({ week: date, subteam })}` },
    { key: "day", label: "By day", href: `/coverage/day${query({ date, subteam })}` },
    ...(canViewWorkload(viewer) 
      ? [
          { key: "handoffs", label: "Handoffs", href: `/coverage/handoffs${query({ week: date, subteam })}` },
          { key: "workload", label: "Workload", href: `/coverage/workload${query({ subteam })}` },
        ]
      : []),
  ];
  return (
    <div className="flex" role="group" aria-label="Coverage view" data-testid="coverage-views">
      {views.map((v, i) => (
        <Link
          key={v.key}
          href={v.href}
          aria-current={view === v.key ? "page" : undefined}
          className={cn(
            "state-layer focus-ring inline-flex h-10 flex-1 items-center justify-center gap-2 border border-outline px-1.5 text-label-l whitespace-nowrap text-on-surface medium:flex-none medium:px-3",
            i === 0 ? "rounded-l-shape-full" : "-ml-px",
            i === views.length - 1 && "rounded-r-shape-full",
            view === v.key && "bg-secondary-container text-on-secondary-container",
          )}
        >
          {view === v.key && <Icon name="check" size={18} className="hidden medium:block" />}
          {v.label}
        </Link>
      ))}
    </div>
  );
}
