import { FilterChip, TextField } from "@/components/m3";
import { ALLERGEN_WORD, ALLERGENS, DIET_WORD, DIETS, FOOD_NOTE_MAX, type Food } from "@/lib/rules/food";

/** Food allergies, diets and a note, as chips and a field: goes inside an ActionForm. */
export function FoodFields({ food }: { food: Food }) {
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="text-label-l text-on-surface-variant">Allergies</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => (
            <FilterChip key={a} name="allergen" value={a} defaultChecked={food.allergens.includes(a)}>
              {ALLERGEN_WORD[a]}
            </FilterChip>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-label-l text-on-surface-variant">Diet</legend>
        <div className="flex flex-wrap gap-2">
          {DIETS.map((d) => (
            <FilterChip key={d} name="diet" value={d} defaultChecked={food.diets.includes(d)}>
              {DIET_WORD[d]}
            </FilterChip>
          ))}
        </div>
      </fieldset>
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
