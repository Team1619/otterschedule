/**
 * Home. Pure.
 */
import { kindLabel, type PersonKind, type MembershipRole } from "@/lib/permissions";

const LEAD_LABEL: Partial<Record<MembershipRole, string>> = {
  LEAD: "Lead",
  ASSISTANT_LEAD: "Assistant Lead",
  LEAD_MENTOR: "Lead Mentor",
};

/**
 * The role line: the person type, then each lead role with its subteam ("Fabrication Lead"),
 * then "Planner", "Meal coordinator" and "Admin" where they apply. E.g. "Member · Fabrication Lead",
 * "Mentor · Robot Software Lead Mentor · Planner".
 */
export function roleLine(v: {
  kind: PersonKind;
  isPlanner: boolean;
  isMealCoordinator: boolean;
  isAdmin?: boolean;
  memberships: { role: MembershipRole; isPrimary: boolean; subteam: { name: string } }[];
}): string {
  const leads = [...v.memberships]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.subteam.name.localeCompare(b.subteam.name))
    .flatMap((m) => (LEAD_LABEL[m.role] ? [`${m.subteam.name} ${LEAD_LABEL[m.role]}`] : []));
  return [
    kindLabel(v.kind),
    ...leads,
    // Planner rights need a mentor: a flag on anyone else means nothing.
    ...(v.isPlanner && v.kind === "MENTOR" ? ["Planner"] : []),
    ...(v.isMealCoordinator ? ["Meal coordinator"] : []),
    ...(v.isAdmin ? ["Admin"] : []),
  ].join(" · ");
}

export interface HomeShift {
  localDate: string; // YYYY-MM-DD in the season's time zone
  startsAt: Date;
}

/**
 * "Next 7 days": shifts from today through six days ahead, in date order. When there are
 * none, the next one after that (or null), for "Next: Sat Jan 9, 9:00 am, Fabrication".
 */
export function nextSevenDays<T extends HomeShift>(upcoming: T[], today: string): { week: T[]; next: T | null } {
  const end = new Date(new Date(`${today}T00:00:00Z`).getTime() + 6 * 86_400_000).toISOString().slice(0, 10);
  const sorted = [...upcoming].filter((s) => s.localDate >= today).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const week = sorted.filter((s) => s.localDate <= end);
  return { week, next: week.length ? null : (sorted[0] ?? null) };
}
