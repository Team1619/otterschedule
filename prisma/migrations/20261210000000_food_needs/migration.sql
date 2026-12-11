-- Food allergies and diets, for planning meals.
CREATE TYPE "Allergen" AS ENUM ('MILK', 'EGG', 'FISH', 'SHELLFISH', 'TREE_NUT', 'PEANUT', 'WHEAT', 'SOY', 'SESAME');
CREATE TYPE "Diet" AS ENUM ('VEGETARIAN', 'VEGAN', 'GLUTEN_FREE', 'HALAL', 'KOSHER');

ALTER TABLE "Person"
ADD COLUMN "allergens" "Allergen"[] DEFAULT ARRAY[]::"Allergen"[],
ADD COLUMN "diets" "Diet"[] DEFAULT ARRAY[]::"Diet"[],
ADD COLUMN "foodNote" TEXT,
ADD COLUMN "foodChosen" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Person" ADD CONSTRAINT "Person_foodNote_length" CHECK (char_length("foodNote") <= 200);
