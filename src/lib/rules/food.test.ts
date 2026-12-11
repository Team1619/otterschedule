import { describe, expect, it } from "vitest";
import {
  cleanFoodLabel,
  cleanFoodNote,
  FOOD_LABEL_MAX,
  FOOD_NOTE_MAX,
  foodLabels,
  hasFoodNeeds,
  mealNeeds,
  newFoodKey,
  readFoodCell,
  readFoodForm,
  type Eater,
  type FoodOptions,
} from "./food";

const options: FoodOptions = {
  allergies: [
    { key: "peanuts", kind: "ALLERGY", label: "Peanuts" },
    { key: "tree-nuts", kind: "ALLERGY", label: "Tree nuts" },
    { key: "milk", kind: "ALLERGY", label: "Milk" },
    { key: "sesame", kind: "ALLERGY", label: "Sesame" },
  ],
  diets: [
    { key: "vegetarian", kind: "DIET", label: "Vegetarian" },
    { key: "gluten-free", kind: "DIET", label: "Gluten-free" },
    { key: "halal", kind: "DIET", label: "Halal" },
  ],
};

describe("food form", () => {
  it("keeps picks in the lists' order, each once, and cleans the note", () => {
    expect(readFoodForm(options, { allergens: ["sesame", "peanuts", "peanuts"], diets: ["halal", "vegetarian"], note: "  no   shared fryer " })).toEqual({
      ok: true,
      food: { allergens: ["peanuts", "sesame"], diets: ["vegetarian", "halal"], foodNote: "no shared fryer" },
    });
  });

  it("nothing checked and a blank note is no needs", () => {
    const r = readFoodForm(options, { allergens: [], diets: [], note: "   " });
    expect(r).toEqual({ ok: true, food: { allergens: [], diets: [], foodNote: null } });
    expect(r.ok && hasFoodNeeds(r.food)).toBe(false);
  });

  it("refuses keys that aren't on the right list (removed meanwhile, or a diet sent as an allergy)", () => {
    expect(readFoodForm(options, { allergens: ["mustard"], diets: [], note: "" }).ok).toBe(false);
    expect(readFoodForm(options, { allergens: ["vegetarian"], diets: [], note: "" }).ok).toBe(false);
  });

  it("limits the note", () => {
    expect(cleanFoodNote("x".repeat(FOOD_NOTE_MAX)).ok).toBe(true);
    expect(cleanFoodNote("x".repeat(FOOD_NOTE_MAX + 1)).ok).toBe(false);
  });

  it("shows labels for someone's picks, diets first, skipping keys no longer listed", () => {
    expect(foodLabels(options, { allergens: ["milk", "gone"], diets: ["halal"] })).toEqual(["Halal", "Milk"]);
  });
});

describe("managing the lists", () => {
  it("cleans a label and refuses a blank, long or duplicate one, on either list", () => {
    expect(cleanFoodLabel("  Mustard  seed ", options)).toEqual({ ok: true, label: "Mustard seed" });
    expect(cleanFoodLabel("  ", options).ok).toBe(false);
    expect(cleanFoodLabel("x".repeat(FOOD_LABEL_MAX + 1), options).ok).toBe(false);
    expect(cleanFoodLabel("peanut", options)).toEqual({ ok: false, message: "“Peanuts” is already on the allergies list." });
    expect(cleanFoodLabel("gluten free", options)).toEqual({ ok: false, message: "“Gluten-free” is already on the diets list." });
  });

  it("lets an option keep or re-case its own name", () => {
    expect(cleanFoodLabel("Tree Nuts", options, "tree-nuts")).toEqual({ ok: true, label: "Tree Nuts" });
  });

  it("refuses ; and , which the roster file uses between names", () => {
    expect(cleanFoodLabel("Nuts; seeds", options).ok).toBe(false);
  });

  it("makes a key from the label that isn't taken", () => {
    expect(newFoodKey("Mustard seed", ["peanuts"])).toBe("mustard-seed");
    expect(newFoodKey("Peanuts!", ["peanuts"])).toBe("peanuts-2");
    expect(newFoodKey("Crème fraîche", [])).toBe("creme-fraiche");
  });
});

describe("roster cells", () => {
  it("match labels or keys, any case, a final s or not, separated by ;", () => {
    expect(readFoodCell("Tree Nut; peanuts ;MILK", options.allergies, "allergy")).toEqual({ ok: true, values: ["peanuts", "tree-nuts", "milk"] });
    expect(readFoodCell("tree_nuts", options.allergies, "allergy")).toEqual({ ok: true, values: ["tree-nuts"] });
    expect(readFoodCell("gluten free", options.diets, "diet")).toEqual({ ok: true, values: ["gluten-free"] });
    expect(readFoodCell("  ", options.allergies, "allergy")).toEqual({ ok: true, values: [] });
  });

  it("name what they can't match", () => {
    expect(readFoodCell("peanuts; mustard", options.allergies, "allergy")).toEqual({ ok: false, message: 'Unknown allergy: "mustard".' });
    expect(readFoodCell("vegetarian", options.allergies, "allergy")).toEqual({ ok: false, message: 'Unknown allergy: "vegetarian".' });
  });
});

describe("what a meal needs", () => {
  const e = (name: string, over: Partial<Eater> = {}): Eater => ({ id: name, name, allergens: [], diets: [], foodNote: null, ...over });

  it("groups names by allergy and diet, most people first, names sorted", () => {
    const n = mealNeeds(options, [
      e("Zoe", { allergens: ["peanuts"], diets: ["vegetarian"] }),
      e("ari", { allergens: ["peanuts", "sesame"] }),
      e("Bo", { diets: ["vegetarian", "halal"], foodNote: "no pork gelatin" }),
      e("Cy"),
    ]);
    expect(n.allergies.map((g) => [g.option.key, g.names])).toEqual([
      ["peanuts", ["ari", "Zoe"]],
      ["sesame", ["ari"]],
    ]);
    expect(n.diets.map((g) => [g.option.label, g.names])).toEqual([
      ["Vegetarian", ["Bo", "Zoe"]],
      ["Halal", ["Bo"]],
    ]);
    expect(n.notes).toEqual([{ name: "Bo", note: "no pork gelatin" }]);
  });

  it("is empty when nobody has needs", () => {
    expect(mealNeeds(options, [e("Cy")])).toEqual({ diets: [], allergies: [], notes: [] });
  });
});
