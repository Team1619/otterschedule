/**
 * Diets and food allergies, for planning meals. The lists are the team's own (FoodOption,
 * managed on Meals -> Diets and allergies): each option has a key that never changes and a
 * label people see. A person's picks are keys. This module reads picks from a form or a
 * roster CSV cell, checks new labels, and works out what one meal needs to watch for. Pure.
 */

export type FoodKind = "ALLERGY" | "DIET";

export interface FoodOption {
  key: string;
  kind: FoodKind;
  label: string;
}

/** The team's lists, each in its own order. */
export interface FoodOptions {
  allergies: FoodOption[];
  diets: FoodOption[];
}

export const FOOD_NOTE_MAX = 200;
export const FOOD_LABEL_MAX = 40;

export interface Food {
  allergens: string[];
  diets: string[];
  foodNote: string | null;
}

/** Picked keys in the list's own order, each once; keys no longer on the list are dropped. */
const inOrder = (list: FoodOption[], picked: Iterable<string>) => {
  const set = new Set(picked);
  return list.filter((o) => set.has(o.key)).map((o) => o.key);
};

/** The labels of someone's picks, diets first, in the lists' order. */
export function foodLabels(options: FoodOptions, f: Pick<Food, "allergens" | "diets">): string[] {
  return [...options.diets.filter((o) => f.diets.includes(o.key)), ...options.allergies.filter((o) => f.allergens.includes(o.key))].map((o) => o.label);
}

/** The note: trimmed, inner spaces collapsed, at most FOOD_NOTE_MAX characters. Blank is none. */
export function cleanFoodNote(v: unknown): { ok: true; note: string | null } | { ok: false; message: string } {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if (s.length > FOOD_NOTE_MAX) return { ok: false, message: `Anything else: ${FOOD_NOTE_MAX} characters at most.` };
  return { ok: true, note: s === "" ? null : s };
}

/** From the Settings or planner form: checked diets and allergies, and the note. Keys not on the lists are refused. */
export function readFoodForm(
  options: FoodOptions,
  input: { allergens: unknown[]; diets: unknown[]; note: unknown },
): { ok: true; food: Food } | { ok: false; message: string } {
  const allergens = input.allergens.map(String);
  const diets = input.diets.map(String);
  const known = (list: FoodOption[], keys: string[]) => keys.every((k) => list.some((o) => o.key === k));
  if (!known(options.allergies, allergens) || !known(options.diets, diets)) {
    return { ok: false, message: "That allergy or diet isn't on the list any more. Reload the page and try again." };
  }
  const note = cleanFoodNote(input.note);
  if (!note.ok) return note;
  return { ok: true, food: { allergens: inOrder(options.allergies, allergens), diets: inOrder(options.diets, diets), foodNote: note.note } };
}

// --- Managing the lists ---------------------------------------------------------------------

/** For matching: letter case, spaces, "-" and "_" don't matter, nor a final "s" ("Peanut" is "Peanuts"). */
export const foodMatchKey = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .replace(/s$/, "");

/** A new or changed label: trimmed, 1 to FOOD_LABEL_MAX characters, not already on either list (other than `self`). */
export function cleanFoodLabel(v: unknown, options: FoodOptions, self?: string): { ok: true; label: string } | { ok: false; message: string } {
  const label = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if (!label) return { ok: false, message: "Give it a name." };
  if (label.length > FOOD_LABEL_MAX) return { ok: false, message: `${FOOD_LABEL_MAX} characters at most.` };
  if (/[;,]/.test(label)) return { ok: false, message: "No “;” or “,” in a name: the roster file uses them to separate names." };
  const taken = [...options.allergies, ...options.diets].find((o) => o.key !== self && foodMatchKey(o.label) === foodMatchKey(label));
  if (taken) return { ok: false, message: `“${taken.label}” is already on the ${taken.kind === "ALLERGY" ? "allergies" : "diets"} list.` };
  return { ok: true, label };
}

/** A key for a new option, from its label ("Tree nuts" -> "tree-nuts"), not one already used. */
export function newFoodKey(label: string, used: Iterable<string>): string {
  const base =
    label
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase()
      .slice(0, 40) || "option";
  const taken = new Set(used);
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}-${i}`;
  return key;
}

// --- Roster CSV ----------------------------------------------------------------------------

/**
 * A roster `allergies` or `diets` cell: names separated by ";" (e.g. "peanuts; tree nuts"),
 * matched to the list by label or key, whatever the letter case or a final "s".
 */
export function readFoodCell(raw: string, list: FoodOption[], what: "allergy" | "diet"): { ok: true; values: string[] } | { ok: false; message: string } {
  const byName = new Map<string, string>();
  for (const o of list) {
    byName.set(foodMatchKey(o.key), o.key);
    byName.set(foodMatchKey(o.label), o.key);
  }
  const parts = raw.split(";").map((p) => p.trim()).filter(Boolean);
  const unknown = parts.filter((p) => !byName.has(foodMatchKey(p)));
  if (unknown.length) return { ok: false, message: `Unknown ${what}: ${unknown.map((u) => `"${u}"`).join(", ")}.` };
  return { ok: true, values: inOrder(list, parts.map((p) => byName.get(foodMatchKey(p))!)) };
}

// --- One meal -------------------------------------------------------------------------------

export interface Eater extends Food {
  id: string;
  name: string;
}

export interface MealNeeds {
  /** Each diet or allergy someone eating has, with their names, most people first. */
  diets: { option: FoodOption; names: string[] }[];
  allergies: { option: FoodOption; names: string[] }[];
  notes: { name: string; note: string }[];
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

/** What the people eating one meal need: grouped by allergy and diet, names sorted. */
export function mealNeeds(options: FoodOptions, eaters: Eater[]): MealNeeds {
  const group = (list: FoodOption[], pick: (e: Eater) => string[]) =>
    list
      .map((option) => ({ option, names: eaters.filter((e) => pick(e).includes(option.key)).map((e) => e.name).sort(byName) }))
      .filter((g) => g.names.length)
      .sort((a, b) => b.names.length - a.names.length);
  return {
    diets: group(options.diets, (e) => e.diets),
    allergies: group(options.allergies, (e) => e.allergens),
    notes: eaters
      .filter((e) => e.foodNote)
      .map((e) => ({ name: e.name, note: e.foodNote! }))
      .sort((a, b) => byName(a.name, b.name)),
  };
}

export const hasFoodNeeds = (f: Food) => f.allergens.length > 0 || f.diets.length > 0 || !!f.foodNote;
