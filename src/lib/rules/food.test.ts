import { describe, expect, it } from "vitest";
import { cleanFoodNote, FOOD_NOTE_MAX, hasFoodNeeds, mealNeeds, readAllergensCell, readDietsCell, readFoodForm, type Eater } from "./food";

describe("food form", () => {
  it("keeps the lists in their own order, each once, and cleans the note", () => {
    expect(readFoodForm({ allergens: ["SESAME", "PEANUT", "PEANUT"], diets: ["HALAL", "VEGETARIAN"], note: "  no   shared fryer " })).toEqual({
      ok: true,
      food: { allergens: ["PEANUT", "SESAME"], diets: ["VEGETARIAN", "HALAL"], foodNote: "no shared fryer" },
    });
  });

  it("nothing checked and a blank note is no needs", () => {
    const r = readFoodForm({ allergens: [], diets: [], note: "   " });
    expect(r).toEqual({ ok: true, food: { allergens: [], diets: [], foodNote: null } });
    expect(r.ok && hasFoodNeeds(r.food)).toBe(false);
  });

  it("refuses values that aren't on the lists", () => {
    expect(readFoodForm({ allergens: ["GLUTEN"], diets: [], note: "" }).ok).toBe(false);
    expect(readFoodForm({ allergens: [], diets: ["PALEO"], note: "" }).ok).toBe(false);
  });

  it("limits the note", () => {
    expect(cleanFoodNote("x".repeat(FOOD_NOTE_MAX)).ok).toBe(true);
    expect(cleanFoodNote("x".repeat(FOOD_NOTE_MAX + 1)).ok).toBe(false);
  });
});

describe("roster cells", () => {
  it("reads allergens by name, any case, singular or plural, separated by ;", () => {
    expect(readAllergensCell("Tree Nuts; peanut ;DAIRY;eggs")).toEqual({ ok: true, values: ["PEANUT", "TREE_NUT", "MILK", "EGG"] });
    expect(readAllergensCell("tree_nuts")).toEqual({ ok: true, values: ["TREE_NUT"] });
    expect(readAllergensCell("  ")).toEqual({ ok: true, values: [] });
  });

  it("reads diets", () => {
    expect(readDietsCell("gluten-free; Vegan")).toEqual({ ok: true, values: ["VEGAN", "GLUTEN_FREE"] });
  });

  it("names what it can't read", () => {
    expect(readAllergensCell("peanuts; gluten")).toEqual({ ok: false, message: 'Unknown allergy: "gluten".' });
    expect(readDietsCell("paleo")).toEqual({ ok: false, message: 'Unknown diet: "paleo".' });
  });
});

describe("what a meal needs", () => {
  const e = (name: string, over: Partial<Eater> = {}): Eater => ({ id: name, name, allergens: [], diets: [], foodNote: null, ...over });

  it("groups names by allergen and diet, most people first, names sorted", () => {
    const n = mealNeeds([
      e("Zoe", { allergens: ["PEANUT"], diets: ["VEGETARIAN"] }),
      e("ari", { allergens: ["PEANUT", "SESAME"] }),
      e("Bo", { diets: ["VEGETARIAN", "HALAL"], foodNote: "no pork gelatin" }),
      e("Cy"),
    ]);
    expect(n.allergens).toEqual([
      { allergen: "PEANUT", names: ["ari", "Zoe"] },
      { allergen: "SESAME", names: ["ari"] },
    ]);
    expect(n.diets).toEqual([
      { diet: "VEGETARIAN", names: ["Bo", "Zoe"] },
      { diet: "HALAL", names: ["Bo"] },
    ]);
    expect(n.notes).toEqual([{ name: "Bo", note: "no pork gelatin" }]);
  });

  it("is empty when nobody has needs", () => {
    expect(mealNeeds([e("Cy")])).toEqual({ allergens: [], diets: [], notes: [] });
  });
});
