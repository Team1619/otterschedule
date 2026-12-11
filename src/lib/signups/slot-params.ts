import type { Slot } from "./repeat";
import { cleanSubteamPicks } from "./subteams";

/**
 * Reads repeat-weekly slots from a form or query string: each `slot` is "templateId:weekday";
 * its subteams are every `st-<slot>`, or `defaultSubteam` when the person has one subteam.
 * Shape only; the service checks every slot and subteam against the database.
 */
export function parseSlots(getAll: (key: string) => string[], slotValues: string[]): Slot[] {
  const seen = new Set<string>();
  const out: Slot[] = [];
  for (const v of slotValues.slice(0, 20)) {
    const m = /^([A-Za-z0-9_-]{1,40}):([0-6])$/.exec(v);
    if (!m || seen.has(v)) continue;
    seen.add(v);
    const picked = cleanSubteamPicks(getAll(`st-${v}`)).slice(0, 10);
    out.push({ templateId: m[1], weekday: Number(m[2]), subteamIds: picked.length ? picked : cleanSubteamPicks(getAll("defaultSubteam")).slice(0, 1) });
  }
  return out;
}

/** Slots without subteams (Stop repeating): each `slot` is "templateId:weekday". */
export function parseSlotKeys(slotValues: string[]): { templateId: string; weekday: number }[] {
  return parseSlots(() => [], slotValues).map(({ templateId, weekday }) => ({ templateId, weekday }));
}
