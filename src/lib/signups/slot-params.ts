import type { Slot } from "./repeat";

/**
 * Reads repeat-weekly slots from a form or query string: each `slot` is "templateId:weekday";
 * its subteam is `st-<slot>`, or `defaultSubteam` when the person has one subteam.
 * Shape only; the service checks every slot and subteam against the database.
 */
export function parseSlots(get: (key: string) => string | null, slotValues: string[]): Slot[] {
  const seen = new Set<string>();
  const out: Slot[] = [];
  for (const v of slotValues.slice(0, 20)) {
    const m = /^([A-Za-z0-9_-]{1,40}):([0-6])$/.exec(v);
    if (!m || seen.has(v)) continue;
    seen.add(v);
    const subteamId = get(`st-${v}`) ?? get("defaultSubteam") ?? "";
    out.push({ templateId: m[1], weekday: Number(m[2]), subteamId });
  }
  return out;
}

/** Slots without subteams (Stop repeating): each `slot` is "templateId:weekday". */
export function parseSlotKeys(slotValues: string[]): { templateId: string; weekday: number }[] {
  return parseSlots(() => null, slotValues).map(({ templateId, weekday }) => ({ templateId, weekday }));
}
