-- The team's logo, dark-mode logo and square icon: public images, 1 MB at most.
CREATE TYPE "TeamAssetKind" AS ENUM ('LOGO', 'LOGO_DARK', 'ICON');

CREATE TABLE "TeamAsset" (
    "kind" "TeamAssetKind" NOT NULL,
    "contentType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "hash" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamAsset_pkey" PRIMARY KEY ("kind"),
    CONSTRAINT "TeamAsset_image" CHECK (
      "contentType" IN ('image/png', 'image/webp', 'image/svg+xml')
      AND octet_length("data") BETWEEN 1 AND 1048576
    )
);
