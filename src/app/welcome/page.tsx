import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Avatar, photoUrl } from "@/components/avatar";
import { Banner, Button, Card, FilterChip, Radio, Select, TextField } from "@/components/m3";
import { adminEmailsFromEnv } from "@/lib/admin-config";
import { TeamLogo } from "@/components/team-logo";
import { getBrand } from "@/lib/brand/assets";
import { prisma } from "@/lib/db";
import { KIND_WORD, LEAD_WORD, type Kind, type LeadRole } from "@/lib/people/profile";
import { getActiveSeason } from "@/lib/season";
import { requireViewer } from "@/lib/session";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { finishOnboarding } from "./actions";
import { ImageFileField } from "@/components/image-file-field";

export const dynamic = "force-dynamic";

/**
 * First sign-in. Everyone sets up how they appear and says what they do on the team; kinds
 * and lead roles are requests a planner approves. Someone not on the roster yet waits here,
 * seeing nothing else, until a planner or admin approves them.
 */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const viewer = await requireViewer();
  const [season, team, brand, { edit }] = await Promise.all([getActiveSeason(), getTeam(), getBrand(), searchParams]);
  const me = await prisma.person.findUniqueOrThrow({
    where: { id: viewer.id },
    select: {
      displayName: true,
      rosterName: true,
      nameChosen: true,
      pronouns: true,
      kind: true,
      pending: true,
      onboarded: true,
      requestedKind: true,
      photo: { select: { hash: true } },
      memberships: {
        where: { subteam: { seasonId: season?.id ?? "" } },
        select: { subteamId: true, isPrimary: true, role: true, requestedRole: true, subteam: { select: { name: true } } },
      },
    },
  });
  if (me.onboarded && !me.pending) redirect("/");
  const subteams = season ? await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const primary = me.memberships.find((m) => m.isPrimary);
  const kind: Kind = me.requestedKind ?? me.kind;
  const leadRole: LeadRole = primary?.requestedRole ?? primary?.role ?? "NONE";
  const waiting = me.onboarded && me.pending && edit !== "1";
  // A brand-new install: nobody can let anyone in yet. Say how, for whoever runs the server.
  const noAdmin = me.pending && adminEmailsFromEnv().size === 0 && (await prisma.person.count({ where: { isAdmin: true, active: true } })) === 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-6 px-4 py-10">
      <header className="flex items-center gap-3">
        <TeamLogo brand={brand} className="h-12 max-w-40" />
        <span className="text-title-l text-on-surface">{teamLabel(team)}</span>
      </header>

      {waiting ? (
        <Card variant="filled" className="space-y-4 p-6" data-testid="waiting">
          <h1 className="text-headline-s text-on-surface">Thanks, {me.displayName}</h1>
          <p className="text-body-l text-on-surface">
            A planner will check your answers and let you in. You can close this page; sign in again later.
          </p>
          {noAdmin && (
            <Banner tone="info" testId="no-admin-yet">
              Nobody can let people in yet: this OtterSchedule has no admin. If you run its server, add your email to
              ADMIN_EMAILS in the server&apos;s .env and restart, or run scripts/make-admin.ts. The wiki page Recovering admin
              access explains both.
            </Banner>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-body-m">
            <dt className="text-on-surface-variant">You asked to join as</dt>
            <dd className="text-on-surface">{KIND_WORD[kind]}</dd>
            {primary && (
              <>
                <dt className="text-on-surface-variant">Subteams</dt>
                <dd className="text-on-surface">
                  {[primary, ...me.memberships.filter((m) => !m.isPrimary)].map((m) => m.subteam.name).join(", ")}
                </dd>
                <dt className="text-on-surface-variant">Lead role</dt>
                <dd className="text-on-surface">{LEAD_WORD[leadRole]}</dd>
              </>
            )}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Link href="/welcome?edit=1" className="focus-ring rounded-shape-full px-3 py-2 text-label-l text-primary">
              Change my answers
            </Link>
            <form action={signOut}>
              <Button type="submit" variant="text" icon="logout">
                Sign out
              </Button>
            </form>
          </div>
        </Card>
      ) : (
        <Card variant="outlined" className="space-y-6 p-6">
          <div className="space-y-1">
            <h1 className="text-headline-s text-on-surface">Welcome to OtterSchedule</h1>
            <p className="text-body-m text-on-surface-variant">
              Tell us who you are on the team. A planner checks the role you pick
              {me.pending ? " and lets you in" : " before it changes"}; you can change the rest later in Settings.
            </p>
          </div>
          <ActionForm action={finishOnboarding} submitLabel={me.pending ? "Send to a planner" : "Done"} testId="onboarding">
            <div className="flex flex-col items-start gap-4 medium:flex-row medium:items-center">
              <Avatar name={me.displayName} src={photoUrl(viewer.id, me.photo?.hash)} size={96} />
              <ImageFileField
                kind="photo"
                label="Picture (optional)"
                name="photo"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className="w-full min-w-0 flex-1"
                supportingText="PNG, JPEG or WebP. Large pictures are made smaller."
              />
            </div>
            <TextField
              label="Name"
              name="preferredName"
              defaultValue={me.nameChosen ? me.displayName : ""}
              maxLength={60}
              supportingText={`What the team calls you. Leave blank to use ${me.rosterName}.`}
            />
            <TextField label="Pronouns (optional)" name="pronouns" defaultValue={me.pronouns ?? ""} maxLength={30} supportingText="e.g. she/her, he/him, they/them" />

            <fieldset className="space-y-1">
              <legend className="mb-1 text-title-s text-on-surface">I am a</legend>
              <Radio name="kind" value="MEMBER" defaultChecked={kind === "MEMBER"} required>
                Member (on the team, signing up for shifts)
              </Radio>
              <Radio name="kind" value="MENTOR" defaultChecked={kind === "MENTOR"}>
                Mentor (an approved adult mentor, after FIRST screening)
              </Radio>
              <Radio name="kind" value="VOLUNTEER" defaultChecked={kind === "VOLUNTEER"}>
                Volunteer (a parent or helper; volunteers don&apos;t sign up for shifts)
              </Radio>
            </fieldset>

            {subteams.length > 0 && (
              <>
                <Select label="Primary subteam (members and mentors)" name="primary" defaultValue={primary?.subteamId ?? ""}>
                  <option value="">Pick one</option>
                  {subteams.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
                <fieldset className="space-y-2">
                  <legend className="text-label-l text-on-surface-variant">Also on (optional)</legend>
                  <div className="flex flex-wrap gap-2">
                    {subteams.filter((s) => s.id !== primary?.subteamId).map((s) => (
                      <FilterChip key={s.id} name="secondary" value={s.id} defaultChecked={me.memberships.some((m) => m.subteamId === s.id && !m.isPrimary)}>
                        {s.name}
                      </FilterChip>
                    ))}
                  </div>
                </fieldset>
                <Select label="Lead role on your primary subteam" name="leadRole" defaultValue={leadRole}>
                  {(["NONE", "LEAD", "ASSISTANT_LEAD", "LEAD_MENTOR"] as const).map((r) => (
                    <option key={r} value={r}>
                      {LEAD_WORD[r]}
                      {r === "LEAD" || r === "ASSISTANT_LEAD" ? " (members)" : r === "LEAD_MENTOR" ? " (mentors)" : ""}
                    </option>
                  ))}
                </Select>
              </>
            )}
          </ActionForm>
          {me.pending && (
            <form action={signOut}>
              <Button type="submit" variant="text" icon="logout">
                Sign out
              </Button>
            </form>
          )}
        </Card>
      )}
    </main>
  );
}
