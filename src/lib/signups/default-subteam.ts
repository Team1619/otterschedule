/**
 * Which subteam the Sign up picker starts on, for someone on two or more subteams: the one
 * they already use for the same weekly shift (same template, same weekday) in other weeks,
 * so a person who does Tuesday evenings with Drive Team gets Drive Team. Otherwise their
 * primary subteam. Pure.
 */
export interface PastSignup {
  templateId: string | null;
  weekday: number; // 0 = Sunday ... 6 = Saturday
  subteamId: string;
}

const slot = (templateId: string, weekday: number) => `${templateId}:${weekday}`;

/** The subteam used most often for each weekly slot; on a tie, the one used most recently (later in the list). */
export function usualSubteams(past: PastSignup[], ownSubteams: string[]): Map<string, string> {
  const counts = new Map<string, Map<string, { n: number; last: number }>>();
  past.forEach((p, i) => {
    if (!p.templateId || !ownSubteams.includes(p.subteamId)) return;
    const key = slot(p.templateId, p.weekday);
    const bySubteam = counts.get(key) ?? new Map<string, { n: number; last: number }>();
    const c = bySubteam.get(p.subteamId) ?? { n: 0, last: -1 };
    bySubteam.set(p.subteamId, { n: c.n + 1, last: i });
    counts.set(key, bySubteam);
  });
  const out = new Map<string, string>();
  for (const [key, bySubteam] of counts) {
    const [best] = [...bySubteam].sort(([, a], [, b]) => b.n - a.n || b.last - a.last);
    out.set(key, best[0]);
  }
  return out;
}

export function defaultSubteam(
  shift: { templateId: string | null; weekday: number },
  usual: Map<string, string>,
  primary: string,
): string {
  return (shift.templateId && usual.get(slot(shift.templateId, shift.weekday))) || primary;
}
