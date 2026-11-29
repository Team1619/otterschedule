-- Settings: a preferred name over the roster's, pronouns, self-chosen subteams, pictures.
ALTER TABLE "Person"
ADD COLUMN "rosterName" TEXT,
ADD COLUMN "nameChosen" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "pronouns" TEXT,
ADD COLUMN "subteamsChosen" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "photoOptOut" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Person" SET "rosterName" = "displayName";
ALTER TABLE "Person" ALTER COLUMN "rosterName" SET NOT NULL;
ALTER TABLE "Person" ADD CONSTRAINT "Person_profile_text" CHECK (
  length(btrim("displayName")) BETWEEN 1 AND 100
  AND ("pronouns" IS NULL OR length("pronouns") BETWEEN 1 AND 30)
);

CREATE TYPE "PhotoSource" AS ENUM ('PROVIDER', 'UPLOAD');

CREATE TABLE "PersonPhoto" (
    "personId" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "hash" TEXT NOT NULL,
    "source" "PhotoSource" NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PersonPhoto_pkey" PRIMARY KEY ("personId"),
    CONSTRAINT "PersonPhoto_image" CHECK (
      "contentType" IN ('image/png', 'image/jpeg', 'image/webp')
      AND octet_length("data") BETWEEN 1 AND 1048576
    )
);

ALTER TABLE "PersonPhoto" ADD CONSTRAINT "PersonPhoto_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
