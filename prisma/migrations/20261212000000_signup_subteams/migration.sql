-- A signup can count under more than one of the person's subteams: Signup.subteamId stays the
-- first, and this table holds any others.
CREATE TABLE "SignupSubteam" (
    "signupId" TEXT NOT NULL,
    "subteamId" TEXT NOT NULL,

    CONSTRAINT "SignupSubteam_pkey" PRIMARY KEY ("signupId","subteamId")
);

CREATE INDEX "SignupSubteam_subteamId_idx" ON "SignupSubteam"("subteamId");

ALTER TABLE "SignupSubteam" ADD CONSTRAINT "SignupSubteam_signupId_fkey" FOREIGN KEY ("signupId") REFERENCES "Signup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SignupSubteam" ADD CONSTRAINT "SignupSubteam_subteamId_fkey" FOREIGN KEY ("subteamId") REFERENCES "Subteam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
