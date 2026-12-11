/**
 * Food allergies and diets, for planning meals: the lists, their words, reading them from a
 * form or a roster CSV cell, and what one meal needs to watch for. Pure.
 */

export const ALLERGENS = ["PEANUT", "TREE_NUT", "MILK", "EGG", "WHEAT", "SOY", "SESAME", "FISH", "SHELLFISH"] as const;
export const DIETS = ["VEGETARIAN", "VEGAN", "GLUTEN_FREE", "HALAL", "KOSHER"] as const;
export type Allergen = (typeof ALLERGENS)[number];
export type Diet = (typeof DIETS)[number];

export const ALLERGEN_WORD: Record<Allergen, string> = {
  PEANUT: "Peanuts",
  TREE_NUT: "Tree nuts",
  MILK: "Milk",
  EGG: "Eggs",
  WHEAT: "Wheat",
  SOY: "Soy",
  SESAME: "Sesame",
  FISH: "Fish",
  SHELLFISH: "Shellfish",
};

export const DIET_WORD: Record<Diet, string> = {
  VEGETARIAN: "Vegetarian",
  VEGAN: "Vegan",
  GLUTEN_FREE: "Gluten-free",
  HALAL: "Halal",
  KOSHER: "Kosher",
};

export const FOOD_NOTE_MAX = 200;

export interface Food {
  allergens: Allergen[];
  diets: Diet[];
  foodNote: string | null;
}

/** In the lists' own order, each once. */
const inOrder = <T extends string>(all: readonly T[], picked: Iterable<T>) => {
  const set = new Set(picked);
  return all.filter((x) => set.has(x));
};

/** The note: trimmed, inner spaces collapsed, at most FOOD_NOTE_MAX characters. Blank is none. */
export function cleanFoodNote(v: unknown): { ok: true; note: string | null } | { ok: false; message: string } {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if (s.length > FOOD_NOTE_MAX) return { ok: false, message: `Anything else: ${FOOD_NOTE_MAX} characters at most.` };
  return { ok: true, note: s === "" ? null : s };
}

/** From the Settings or planner form: checked allergens and diets, and the note. Unknown values are refused. */
export function readFoodForm(input: { allergens: unknown[]; diets: unknown[]; note: unknown }): { ok: true; food: Food } | { ok: false; message: string } {
  const allergens = input.allergens.map(String);
  const diets = input.diets.map(String);
  if (allergens.some((a) => !(ALLERGENS as readonly string[]).includes(a)) || diets.some((d) => !(DIETS as readonly string[]).includes(d))) {
    return { ok: false, message: "That allergy or diet isn't on the list." };
  }
  const note = cleanFoodNote(input.note);
  if (!note.ok) return note;
  return { ok: true, food: { allergens: inOrder(ALLERGENS, allergens as Allergen[]), diets: inOrder(DIETS, diets as Diet[]), foodNote: note.note } };
}

// --- Roster CSV ----------------------------------------------------------------------------

const key = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, " ");

const ALLERGEN_NAMES: Record<string, Allergen> = {
  peanut: "PEANUT",
  peanuts: "PEANUT",
  "tree nut": "TREE_NUT",
  "tree nuts": "TREE_NUT",
  milk: "MILK",
  dairy: "MILK",
  egg: "EGG",
  eggs: "EGG",
  wheat: "WHEAT",
  soy: "SOY",
  soya: "SOY",
  sesame: "SESAME",
  fish: "FISH",
  shellfish: "SHELLFISH",
};

const DIET_NAMES: Record<string, Diet> = {
  vegetarian: "VEGETARIAN",
  vegan: "VEGAN",
  "gluten free": "GLUTEN_FREE",
  halal: "HALAL",
  kosher: "KOSHER",
};

function readList<T extends string>(raw: string, names: Record<string, T>, all: readonly T[], what: string): { ok: true; values: T[] } | { ok: false; message: string } {
  const parts = raw.split(";").map(key).filter(Boolean);
  const unknown = parts.filter((p) => !names[p]);
  if (unknown.length) return { ok: false, message: `Unknown ${what}: ${unknown.map((u) => `"${u}"`).join(", ")}.` };
  return { ok: true, values: inOrder(all, parts.map((p) => names[p])) };
}

/** A roster `allergies` cell: names separated by ";" (e.g. "peanuts; tree nuts"), any letter case. */
export function readAllergensCell(raw: string) {
  return readList(raw, ALLERGEN_NAMES, ALLERGENS, "allergy");
}

/** A roster `diets` cell: names separated by ";" (e.g. "vegetarian; halal"), any letter case. */
export function readDietsCell(raw: string) {
  return readList(raw, DIET_NAMES, DIETS, "diet");
}

// --- One meal -------------------------------------------------------------------------------

export interface Eater extends Food {
  id: string;
  name: string;
}

export interface MealNeeds {
  /** Each allergen someone eating has, with their names, most people first. */
  allergens: { allergen: Allergen; names: string[] }[];
  diets: { diet: Diet; names: string[] }[];
  notes: { name: string; note: string }[];
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

/** What the people eating one meal need: grouped by allergen and diet, names sorted. */
export function mealNeeds(eaters: Eater[]): MealNeeds {
  const group = <T extends string>(all: readonly T[], pick: (e: Eater) => readonly T[]) =>
    all
      .map((x) => ({ x, names: eaters.filter((e) => pick(e).includes(x)).map((e) => e.name).sort(byName) }))
      .filter((g) => g.names.length)
      .sort((a, b) => b.names.length - a.names.length);
  return {
    allergens: group(ALLERGENS, (e) => e.allergens).map(({ x, names }) => ({ allergen: x, names })),
    diets: group(DIETS, (e) => e.diets).map(({ x, names }) => ({ diet: x, names })),
    notes: eaters
      .filter((e) => e.foodNote)
      .map((e) => ({ name: e.name, note: e.foodNote! }))
      .sort((a, b) => byName(a.name, b.name)),
  };
}

export const hasFoodNeeds = (f: Food) => f.allergens.length > 0 || f.diets.length > 0 || !!f.foodNote;
