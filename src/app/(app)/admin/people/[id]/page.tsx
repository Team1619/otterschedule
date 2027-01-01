import Link from "next/link";
import { notFound } from "next/navigation";
import { plannerResetCalendarLink } from "@/app/(app)/my-shifts/calendar-link/actions";
import { plannerRemovePhoto, plannerSubteamsToRoster } from "@/app/(app)/planner/people/actions";
import { ActionForm } from "@/components/action-form";
import { Avatar, photoUrl } from "@/components/avatar";
import { Banner, Card, Checkbox, Icon, Radio, Select, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { adminEmailsFromEnv } from "@/lib/admin-config";
import { prisma } from "@/lib/db";
import { deleteBlockers } from "@/lib/people/delete";
import { KIND_WORD, LEAD_WORD, withPronouns } from "@/lib/people/profile";
import { getActiveSeason } from "@/lib/season";
import { requireAdmin } from "@/lib/session";
import { adminDeletePerson, adminSetActive, adminSignOutEverywhere, adminUpdateProfile, adminUpdateRoles, adminUpdateSubteams, adminUploadPhoto } from "../actions";
import { ImageFileField } from "@/components/image-file-field";

export const dynamic = "force-dynamic";

/** Everything about one person, for admins. */
export default async function AdminPersonPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const season = await getActiveSeason();
  const p = await prisma.person.findUnique({
    where: { id },
    include: {
      photo: { select: { hash: true, source: true } },
      memberships: { where: { subteam: { seasonId: season?.id ?? "" } }, include: { subteam: { select: { name: true } } }, orderBy: [{ isPrimary: "desc" }, { subteam: { name: "asc" } }] },
      user: { select: { _count: { select: { sessions: true } }, accounts: { select: { providerId: true } } } },
      _count: { select: { signups: true } },
    },
  });
  if (!p) notFound();
  const subteams = season ? await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const notOn = subteams.filter((s) => !p.memberships.some((m) => m.subteamId === s.id));
  const viaServer = adminEmailsFromEnv().has(p.email.toLowerCase());
  const self = p.id === admin.id;
  const cantDelete = deleteBlockers({
    self,
    adminViaServer: viaServer,
    signups: p._count.signups,
    signupsForOthers: await prisma.signup.count({ where: { createdById: p.id, personId: { not: p.id } } }),
  });

  return (
    <section className="space-y-6">
      <PageHeader title={withPronouns(p.displayName, p.pronouns)} back={{ href: "/admin/people", label: "People" }}>
        {[KIND_WORD[p.kind], p.isPlanner ? "Planner" : null, p.isTeamLead ? "Team lead" : null, p.isMealCoordinator ? "Meal coordinator" : null, p.isAdmin || viaServer ? "Admin" : null]
          .filter(Boolean)
          .join(" · ")}{" "}
        · {p.email}
      </PageHeader>
      {p.pending && (
        <Banner tone="info">
          Waiting for approval. <Link href="/planner/requests" className="underline">Let them in on Requests</Link>.
        </Banner>
      )}
      {!p.active && <Banner tone="error">Deactivated: they cannot sign in.</Banner>}
      <p className="flex items-start gap-2 text-body-m text-on-surface-variant">
        <Icon name="info" size={20} className="mt-px shrink-0" />
        The next roster CSV import sets names, email, kind, subteams, lead roles and flags from the file again
        {p.subteamsChosen ? " (except their subteams, which they set themselves)" : ""}.
      </p>
      {(p.kind === "MEMBER" || p.kind === "MENTOR") && p.active && !p.pending && (
        <Link href={`/planner/people/${p.id}`} className="focus-ring inline-flex items-center gap-2 rounded-shape-sm text-title-s text-primary">
          <Icon name="event_available" size={20} />
          Their week and signups
          <Icon name="chevron_right" size={20} />
        </Link>
      )}

      <Card variant="outlined" className="space-y-4 p-4" data-testid="admin-profile">
        <h2 className="text-title-l text-on-surface">Profile</h2>
        <div className="flex flex-col items-start gap-4 medium:flex-row medium:items-center">
          <Avatar name={p.displayName} src={photoUrl(p.id, p.photo?.hash)} size={96} />
          <div className="w-full min-w-0 flex-1 space-y-2">
            <ActionForm action={adminUploadPhoto} submitLabel={p.photo ? "Replace picture" : "Upload a picture"} submitVariant="tonal" submitIcon="photo_camera">
              <input type="hidden" name="personId" value={p.id} />
              <ImageFileField kind="photo" label="Picture" name="photo" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" required supportingText="PNG, JPEG or WebP. Large pictures are made smaller." />
            </ActionForm>
            {p.photo && (
              <ActionForm action={plannerRemovePhoto} submitLabel="Remove picture" submitVariant="text" submitIcon="delete" confirm={{ title: "Remove their picture?", confirmLabel: "Remove" }}>
                <input type="hidden" name="personId" value={p.id} />
              </ActionForm>
            )}
          </div>
        </div>
        <ActionForm action={adminUpdateProfile} testId="admin-profile-form" className="max-w-md">
          <input type="hidden" name="personId" value={p.id} />
          <TextField label="Name shown in the app" name="displayName" defaultValue={p.displayName} required maxLength={100} />
          <TextField label="Roster name" name="rosterName" defaultValue={p.rosterName} required maxLength={100} />
          <TextField label="Pronouns" name="pronouns" defaultValue={p.pronouns ?? ""} maxLength={30} />
          <TextField label="Email" name="email" type="email" defaultValue={p.email} required supportingText="A new address signs them out; they sign in again with it." />
        </ActionForm>
      </Card>

      <Card variant="outlined" className="space-y-4 p-4" data-testid="admin-roles">
        <h2 className="text-title-l text-on-surface">Roles</h2>
        <ActionForm action={adminUpdateRoles} testId="admin-roles-form" className="max-w-md">
          <input type="hidden" name="personId" value={p.id} />
          <fieldset className="flex flex-col items-start gap-1">
            <legend className="mb-1 text-title-s text-on-surface">Kind</legend>
            {(["MEMBER", "MENTOR", "VOLUNTEER"] as const).map((k) => (
              <Radio key={k} name="kind" value={k} defaultChecked={p.kind === k}>
                {KIND_WORD[k]}
                {k === "VOLUNTEER" ? " (leaves their subteams; upcoming signups are dropped)" : ""}
              </Radio>
            ))}
          </fieldset>
          <div className="flex flex-col items-start">
            <Checkbox name="isPlanner" defaultChecked={p.isPlanner}>
              Planner (mentors only)
            </Checkbox>
            <Checkbox name="isTeamLead" defaultChecked={p.isTeamLead}>
              Team lead, such as a captain (members only). Sees every member&apos;s shifts and every subteam
            </Checkbox>
            <Checkbox name="isMealCoordinator" defaultChecked={p.isMealCoordinator}>
              Meal coordinator
            </Checkbox>
            <Checkbox name="isAdmin" defaultChecked={p.isAdmin} disabled={self && p.isAdmin}>
              Admin{self ? " (you can't remove your own)" : ""}
              {viaServer ? " — also set on the server (ADMIN_EMAILS)" : ""}
            </Checkbox>
          </div>
          {self && p.isAdmin && <input type="hidden" name="isAdmin" value="on" />}
        </ActionForm>
      </Card>

      {season && p.kind !== "VOLUNTEER" && (
        <Card variant="outlined" className="space-y-4 p-4" data-testid="admin-subteams">
          <h2 className="text-title-l text-on-surface">Subteams</h2>
          <ActionForm action={adminUpdateSubteams} testId="admin-subteams-form">
            <input type="hidden" name="personId" value={p.id} />
            {p.memberships.length > 0 && (
              <fieldset className="space-y-3">
                <legend className="sr-only">Their subteams</legend>
                {p.memberships.map((m) => (
                  <div key={m.subteamId} className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid={`membership-${m.subteam.name}`}>
                    <Radio name="primary" value={m.subteamId} defaultChecked={m.isPrimary} className="min-w-48 flex-1">
                      {m.subteam.name}
                      {m.requestedRole ? ` (asked to be ${LEAD_WORD[m.requestedRole].toLowerCase()})` : ""}
                    </Radio>
                    <Select label={`Lead role on ${m.subteam.name}`} name={`role-${m.subteamId}`} defaultValue={m.role} className="w-52">
                      {(["NONE", "LEAD", "ASSISTANT_LEAD", "LEAD_MENTOR"] as const).map((r) => (
                        <option key={r} value={r}>
                          {LEAD_WORD[r]}
                        </option>
                      ))}
                    </Select>
                    <Checkbox name={`remove-${m.subteamId}`}>Remove</Checkbox>
                  </div>
                ))}
                <p className="text-body-m text-on-surface-variant">The selected one is their primary subteam.</p>
              </fieldset>
            )}
            {notOn.length > 0 && (
              <Select label="Add to a subteam" name="add" defaultValue="" className="max-w-md">
                <option value="">None</option>
                {notOn.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
          </ActionForm>
          {p.subteamsChosen && (
            <ActionForm action={plannerSubteamsToRoster} submitLabel="Use the roster's subteams" submitVariant="text" className="space-y-0">
              <input type="hidden" name="personId" value={p.id} />
            </ActionForm>
          )}
        </Card>
      )}

      <Card variant="outlined" className="space-y-3 p-4" data-testid="admin-access">
        <h2 className="text-title-l text-on-surface">Access</h2>
        <p className="text-body-m text-on-surface-variant">
          {p.user ? `Signs in with ${p.user.accounts.map((a) => a.providerId).join(", ") || "the dev login"}; ${p.user._count.sessions} active ${p.user._count.sessions === 1 ? "session" : "sessions"}.` : "Has not signed in yet."}
        </p>
        <div className="flex flex-wrap gap-2">
          {p.user && p.user._count.sessions > 0 && (
            <ActionForm action={adminSignOutEverywhere} submitLabel="Sign them out everywhere" submitVariant="tonal" submitIcon="logout">
              <input type="hidden" name="personId" value={p.id} />
            </ActionForm>
          )}
          {p.calendarToken && (
            <ActionForm action={plannerResetCalendarLink} submitLabel="Turn off their calendar link" submitVariant="tonal" submitIcon="link">
              <input type="hidden" name="personId" value={p.id} />
            </ActionForm>
          )}
          {!self &&
            (p.active ? (
              <ActionForm
                action={adminSetActive}
                submitLabel="Deactivate"
                submitVariant="text"
                submitIcon="do_not_disturb_on"
                confirm={{ title: `Deactivate ${p.displayName}?`, body: "They can no longer sign in, and their upcoming signups are dropped. Nothing is deleted.", confirmLabel: "Deactivate" }}
              >
                <input type="hidden" name="personId" value={p.id} />
                <input type="hidden" name="active" value="no" />
              </ActionForm>
            ) : (
              <ActionForm action={adminSetActive} submitLabel="Reactivate" submitVariant="tonal" submitIcon="refresh">
                <input type="hidden" name="personId" value={p.id} />
                <input type="hidden" name="active" value="yes" />
              </ActionForm>
            ))}
          {cantDelete.length === 0 && (
            <ActionForm
              action={adminDeletePerson}
              submitLabel="Delete for good"
              submitVariant="text"
              submitIcon="delete"
              testId="admin-delete"
              confirm={{
                title: `Delete ${p.displayName} for good?`,
                body: "Their account, sign-in, picture, subteams, notifications and calendar link are removed, and this can't be undone. If they sign in again with a team email, they're added back as someone new. To keep them out, deactivate them instead.",
                confirmLabel: "Delete",
              }}
            >
              <input type="hidden" name="personId" value={p.id} />
            </ActionForm>
          )}
        </div>
        {!self && cantDelete.length > 0 && (
          <p className="text-body-s text-on-surface-variant" data-testid="admin-cant-delete">
            Can&apos;t be deleted: {cantDelete.join(" ")} Deactivating keeps that history.
          </p>
        )}
      </Card>
    </section>
  );
}
