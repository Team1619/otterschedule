-- The allergy and diet lists become the team's own (FoodOption), managed on Meals -> Diets and
-- allergies. A person's picks change from the fixed enums to option keys.
CREATE TYPE "FoodKind" AS ENUM ('ALLERGY', 'DIET');

CREATE TABLE "FoodOption" (
    "key" TEXT NOT NULL,
    "kind" "FoodKind" NOT NULL,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FoodOption_pkey" PRIMARY KEY ("key")
);

-- Labels are unique across both lists, whatever their letter case: checked by the app
-- (cleanFoodLabel), which matches more loosely than an index could.
ALTER TABLE "FoodOption" ADD CONSTRAINT "FoodOption_label_length" CHECK (char_length("label") BETWEEN 1 AND 40);

-- The lists so far: the nine major allergens and five common diets.
INSERT INTO "FoodOption" ("key", "kind", "label", "position", "updatedAt") VALUES
  ('peanuts', 'ALLERGY', 'Peanuts', 0, now()),
  ('tree-nuts', 'ALLERGY', 'Tree nuts', 1, now()),
  ('milk', 'ALLERGY', 'Milk', 2, now()),
  ('eggs', 'ALLERGY', 'Eggs', 3, now()),
  ('wheat', 'ALLERGY', 'Wheat', 4, now()),
  ('soy', 'ALLERGY', 'Soy', 5, now()),
  ('sesame', 'ALLERGY', 'Sesame', 6, now()),
  ('fish', 'ALLERGY', 'Fish', 7, now()),
  ('shellfish', 'ALLERGY', 'Shellfish', 8, now()),
  ('vegetarian', 'DIET', 'Vegetarian', 0, now()),
  ('vegan', 'DIET', 'Vegan', 1, now()),
  ('gluten-free', 'DIET', 'Gluten-free', 2, now()),
  ('halal', 'DIET', 'Halal', 3, now()),
  ('kosher', 'DIET', 'Kosher', 4, now());

-- Everyone's picks, from enum values to those keys.
ALTER TABLE "Person" ALTER COLUMN "allergens" DROP DEFAULT, ALTER COLUMN "diets" DROP DEFAULT;
ALTER TABLE "Person" ALTER COLUMN "allergens" TYPE TEXT[] USING array_replace(array_replace(array_replace(array_replace(array_replace(array_replace(array_replace(array_replace(array_replace("allergens"::TEXT[], 'PEANUT', 'peanuts'), 'TREE_NUT', 'tree-nuts'), 'MILK', 'milk'), 'EGG', 'eggs'), 'WHEAT', 'wheat'), 'SOY', 'soy'), 'SESAME', 'sesame'), 'FISH', 'fish'), 'SHELLFISH', 'shellfish');
ALTER TABLE "Person" ALTER COLUMN "diets" TYPE TEXT[] USING array_replace(array_replace(array_replace(array_replace(array_replace("diets"::TEXT[], 'VEGETARIAN', 'vegetarian'), 'VEGAN', 'vegan'), 'GLUTEN_FREE', 'gluten-free'), 'HALAL', 'halal'), 'KOSHER', 'kosher');
ALTER TABLE "Person" ALTER COLUMN "allergens" SET DEFAULT ARRAY[]::TEXT[], ALTER COLUMN "diets" SET DEFAULT ARRAY[]::TEXT[];

DROP TYPE "Allergen";
DROP TYPE "Diet";
