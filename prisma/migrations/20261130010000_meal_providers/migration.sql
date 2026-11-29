-- Who is providing each meal: free text, never linked to a person.
CREATE TABLE "MealProvider" (
    "id" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "meal" "Meal" NOT NULL,
    "provider" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MealProvider_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MealProvider_provider_length" CHECK (length(btrim("provider")) BETWEEN 1 AND 100)
);

CREATE UNIQUE INDEX "MealProvider_seasonId_date_meal_key" ON "MealProvider"("seasonId", "date", "meal");

ALTER TABLE "MealProvider" ADD CONSTRAINT "MealProvider_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MealProvider" ADD CONSTRAINT "MealProvider_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;
