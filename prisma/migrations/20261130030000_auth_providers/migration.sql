-- Sign-in providers set up by admins: Google or any OpenID Connect provider.
CREATE TYPE "AuthProviderKind" AS ENUM ('GOOGLE', 'OIDC');

CREATE TABLE "AuthProvider" (
    "slug" TEXT NOT NULL,
    "kind" "AuthProviderKind" NOT NULL,
    "label" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "style" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "clientId" TEXT NOT NULL,
    "clientSecretSealed" TEXT NOT NULL,
    "discoveryUrl" TEXT,
    "authorizationUrl" TEXT,
    "tokenUrl" TEXT,
    "userInfoUrl" TEXT,
    "scopes" TEXT NOT NULL DEFAULT 'openid email profile',
    "trustEmails" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuthProvider_pkey" PRIMARY KEY ("slug"),
    -- Google is always "google"; other ids are lower-case letters, digits and dashes.
    CONSTRAINT "AuthProvider_slug" CHECK (("kind" = 'GOOGLE') = ("slug" = 'google') AND "slug" ~ '^[a-z][a-z0-9-]{1,29}$'),
    -- The secret is never stored in the clear.
    CONSTRAINT "AuthProvider_sealed" CHECK ("clientSecretSealed" LIKE 'v1.%'),
    -- Only OpenID Connect providers can be trusted for email verification.
    CONSTRAINT "AuthProvider_trust" CHECK ("kind" = 'OIDC' OR NOT "trustEmails")
);
