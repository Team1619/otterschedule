import { FilterChip, TextField } from "@/components/m3";
import { FOOD_NOTE_MAX, type Food, type FoodOptions } from "@/lib/rules/food";

/** Food allergies, diets and a note, as chips and a field: goes inside an ActionForm. */
export function FoodFields({ food, options }: { food: Food; options: FoodOptions }) {
  const lists = [
    { legend: "Diet", name: "diet", list: options.diets, picked: food.diets },
    { legend: "Allergies", name: "allergen", list: options.allergies, picked: food.allergens },
  ];
  return (
    <>
      {lists
        .filter((l) => l.list.length)
        .map((l) => (
          <fieldset key={l.name} className="space-y-2">
            <legend className="text-label-l text-on-surface-variant">{l.legend}</legend>
            <div className="flex flex-wrap gap-2">
              {l.list.map((o) => (
                <FilterChip key={o.key} name={l.name} value={o.key} defaultChecked={l.picked.includes(o.key)}>
                  {o.label}
                </FilterChip>
              ))}
            </div>
          </fieldset>
        ))}
      <TextField
        label="Anything else"
        name="foodNote"
        defaultValue={food.foodNote ?? ""}
        maxLength={FOOD_NOTE_MAX}
        className="max-w-xl"
        supportingText="Another allergy, how severe it is, or what to avoid. Optional."
      />
    </>
  );
}
