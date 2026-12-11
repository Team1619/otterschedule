import { cookies } from "next/headers";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Avatar, photoUrl } from "@/components/avatar";
import { Card, FilterChip, Icon, Select, Switch, TextField, ThemeToggle } from "@/components/m3";
import { PushDevice } from "@/components/push-device";
import { vapidKeys } from "@/lib/push/send";
import { topicsFor } from "@/lib/push/topics";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/lib/db";
import { roleLine } from "@/lib/home";
import { canHaveCalendarLink, canSignUp, kindLabel, roleLabel } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireViewer } from "@/lib/session";
import { parseThemeMode, THEME_COOKIE } from "@/lib/theme/mode";
import { KIND_WORD, LEAD_WORD } from "@/lib/people/profile";
import { savePushTopics, turnOffPushEverywhere } from "./push-actions";
import { allowProviderPhoto, removePhoto, requestRole, updateFood, updateProfile, updateSubteams, uploadPhoto, withdrawRoleRequest } from "./actions";
import { FoodFields } from "@/components/food-fields";
import { loadFoodOptions } from "@/lib/food-options";
import { ImageFileField } from "@/components/image-file-field";

export const dynamic = "force-dynamic";

/** The signed-in person's own settings: name, pronouns, picture, subteams, theme. */
export default async function SettingsPage() {
  const viewer = await requireViewer();
  const [me, season, jar, foodOptions] = await Promise.all([
    prisma.person.findUniqueOrThrow({
      where: { id: viewer.id },
      select: {
        email: true,
        rosterName: true,
        nameChosen: true,
        displayName: true,
        pronouns: true,
        photoOptOut: true,
        subteamsChosen: true,
        requestedKind: true,
        pushOff: true,
        allergens: true,
        diets: true,
        foodNote: true,
        _count: { select: { pushSubscriptions: true } },
        photo: { select: { hash: true, source: true } },
        user: { select: { accounts: { select: { providerId: true } } } },
      },
    }),
    getActiveSeason(),
    cookies(),
    loadFoodOptions(prisma),
  ]);
  const subteams = season ? await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const memberships = season
    ? await prisma.subteamMembership.findMany({ where: { personId: viewer.id, subteam: { seasonId: season.id } }, select: { subteamId: true, isPrimary: true, role: true, requestedRole: true } })
    : [];
  const primary = memberships.find((m) => m.isPrimary)?.subteamId ?? "";
  const primaryRole = memberships.find((m) => m.isPrimary)?.role ?? "NONE";
  const askedRole = memberships.find((m) => m.requestedRole)?.requestedRole ?? null;
  const led = new Set(memberships.filter((m) => m.role !== "NONE").map((m) => m.subteamId));
  const fromProvider = (me.user?.accounts ?? []).some((a) => a.providerId !== "credential");
  const photo = photoUrl(viewer.id, me.photo?.hash);
  const pushTopics = topicsFor(viewer);
  const vapidPublicKey = pushTopics.length ? (await vapidKeys()).publicKey : null;
  const devices = me._count.pushSubscriptions;

  return (
    <section className="space-y-6">
      <PageHeader title="Settings">How you appear to the team, your subteams, and what you eat.</PageHeader>

      <Card variant="outlined" className="space-y-4 p-4" data-testid="settings-profile">
        <h2 className="text-title-l text-on-surface">Profile</h2>
        <div className="flex flex-col items-start gap-4 medium:flex-row medium:items-center">
          <Avatar name={me.displayName} src={photo} size={96} />
          <div className="w-full min-w-0 flex-1 space-y-2">
            <ActionForm action={uploadPhoto} submitLabel={photo ? "Replace picture" : "Upload a picture"} submitVariant="tonal" submitIcon="photo_camera">
              <ImageFileField kind="photo" label="Picture" name="photo" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" required supportingText="PNG, JPEG or WebP; large pictures are made smaller. Only people signed in to the app see it." />
            </ActionForm>
            {photo && (
              <ActionForm
                action={removePhoto}
                submitLabel="Remove picture"
                submitVariant="text"
                submitIcon="delete"
                confirm={{
                  title: "Remove your picture?",
                  body: fromProvider ? "Your initials show instead, and your sign-in picture is not brought back." : undefined,
                  confirmLabel: "Remove",
                }}
              />
            )}
            {!photo && me.photoOptOut && fromProvider && (
              <ActionForm action={allowProviderPhoto} submitLabel="Use my sign-in picture" submitVariant="text" submitIcon="refresh" />
            )}
          </div>
        </div>
        <ActionForm action={updateProfile} testId="profile-form" className="max-w-md">
          <TextField
            label="Name"
            name="preferredName"
            defaultValue={me.nameChosen ? me.displayName : ""}
            maxLength={60}
            supportingText={`What the team sees. Leave blank to use your roster name, ${me.rosterName}.`}
          />
          <TextField label="Pronouns" name="pronouns" defaultValue={me.pronouns ?? ""} maxLength={30} supportingText="Optional, e.g. she/her, he/him, they/them. Shown next to your name." />
        </ActionForm>
      </Card>

      {canSignUp(viewer) && season && (
        <Card variant="outlined" className="space-y-4 p-4" data-testid="settings-subteams">
          <div>
            <h2 className="text-title-l text-on-surface">Subteams</h2>
            <p className="text-body-m text-on-surface-variant">
              Your primary subteam is the one you sign up under by default. Upcoming signups under a subteam you leave move to your
              primary one.{" "}
              {me.subteamsChosen
                ? "You set these yourself, so roster imports leave them alone."
                : "Until you change them here, they follow the team roster."}
            </p>
          </div>
          <ActionForm action={updateSubteams} testId="subteams-form">
            <Select label="Primary subteam" name="primary" defaultValue={primary} required className="max-w-md">
              {!primary && <option value="">Pick one</option>}
              {subteams.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <fieldset className="space-y-2">
              <legend className="text-label-l text-on-surface-variant">Also on</legend>
              <div className="flex flex-wrap gap-2">
                {subteams.filter((s) => s.id !== primary).map((s) => (
                  <FilterChip key={s.id} name="secondary" value={s.id} defaultChecked={memberships.some((m) => m.subteamId === s.id && !m.isPrimary)}>
                    {s.name}
                  </FilterChip>
                ))}
              </div>
            </fieldset>
            {led.size > 0 && (
              <p className="flex items-start gap-2 text-body-m text-on-surface-variant">
                <Icon name="info" size={20} className="mt-px shrink-0" />
                You lead {subteams.filter((s) => led.has(s.id)).map((s) => s.name).join(" and ")}, so you stay on it. A planner changes lead roles.
              </p>
            )}
          </ActionForm>
        </Card>
      )}

      {canSignUp(viewer) && (
        <Card variant="outlined" className="space-y-4 p-4" data-testid="settings-food">
          <div>
            <h2 className="text-title-l text-on-surface">Food</h2>
            <p className="text-body-m text-on-surface-variant">
              For the meals at shifts. Only meal coordinators and planners see these, to plan the food. Leave it all blank if
              you can eat anything.
            </p>
          </div>
          <ActionForm action={updateFood} testId="food-form">
            <FoodFields food={me} options={foodOptions} />
          </ActionForm>
        </Card>
      )}

      <Card variant="outlined" className="space-y-4 p-4" data-testid="settings-role">
        <div>
          <h2 className="text-title-l text-on-surface">Your role</h2>
          <p className="text-body-m text-on-surface-variant">
            {KIND_WORD[viewer.kind]}
            {primaryRole !== "NONE" ? ` · ${LEAD_WORD[primaryRole]} of ${subteams.find((s) => s.id === primary)?.name ?? ""}` : ""}. A
            change goes to the planners to approve.
          </p>
        </div>
        {(me.requestedKind || askedRole) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-shape-sm bg-surface-container px-3 py-2" data-testid="role-asked">
            <span className="min-w-0 flex-1 text-body-m text-on-surface">
              Waiting for a planner:{" "}
              {[me.requestedKind ? `be a ${KIND_WORD[me.requestedKind].toLowerCase()}` : null, askedRole ? (askedRole === "NONE" ? "step down as a lead" : `be ${LEAD_WORD[askedRole].toLowerCase()}`) : null]
                .filter(Boolean)
                .join(", ")}
            </span>
            <ActionForm action={withdrawRoleRequest} submitLabel="Withdraw" submitVariant="text" className="space-y-0" />
          </div>
        )}
        <ActionForm action={requestRole} submitLabel="Ask for this role" submitVariant="tonal" testId="role-form">
          <Select label="I am a" name="kind" defaultValue={me.requestedKind ?? viewer.kind} className="max-w-60">
            {(["MEMBER", "MENTOR", "VOLUNTEER"] as const).map((k) => (
              <option key={k} value={k}>
                {KIND_WORD[k]}
              </option>
            ))}
          </Select>
          {primary && (
            <Select label="Lead role on your primary subteam" name="leadRole" defaultValue={askedRole ?? primaryRole} className="max-w-60">
              {(["NONE", "LEAD", "ASSISTANT_LEAD", "LEAD_MENTOR"] as const).map((r) => (
                <option key={r} value={r}>
                  {LEAD_WORD[r]}
                </option>
              ))}
            </Select>
          )}
        </ActionForm>
      </Card>

      {vapidPublicKey && (
        <Card variant="outlined" className="space-y-4 p-4" data-testid="settings-notifications">
          <div>
            <h2 className="text-title-l text-on-surface">Notifications</h2>
            <p className="text-body-m text-on-surface-variant">
              Get a notification on this phone or computer, even with OtterSchedule closed. Turn it on on each device you
              use. Notifications never include a drop&apos;s reason or note.
            </p>
          </div>
          <PushDevice publicKey={vapidPublicKey} />
          {devices > 0 && (
            <ActionForm
              action={turnOffPushEverywhere}
              submitLabel="Turn off everywhere"
              submitVariant="text"
              testId="push-everywhere"
              confirm={{ title: "Turn notifications off on every device?", confirmLabel: "Turn off" }}
            >
              <p className="text-body-m text-on-surface-variant" data-testid="push-device-count">
                On {devices} {devices === 1 ? "device" : "devices"} in all.
              </p>
            </ActionForm>
          )}
          <ActionForm action={savePushTopics} submitLabel="Save" testId="push-topics" className="max-w-xl">
            <fieldset className="space-y-1">
              <legend className="text-label-l text-on-surface-variant">Notify me about</legend>
              {pushTopics.map((t) => (
                <Switch key={t.topic} name="topic" value={t.topic} defaultChecked={!me.pushOff.includes(t.topic)}>
                  <span>
                    <span className="block text-body-l text-on-surface">{t.label}</span>
                    <span className="block text-body-m text-on-surface-variant">{t.detail}</span>
                  </span>
                </Switch>
              ))}
            </fieldset>
          </ActionForm>
        </Card>
      )}

      <Card variant="outlined" className="space-y-3 p-4">
        <h2 className="text-title-l text-on-surface">Appearance</h2>
        <ThemeToggle mode={parseThemeMode(jar.get(THEME_COOKIE)?.value)} />
      </Card>

      <Card variant="outlined" className="space-y-2 p-4" data-testid="settings-roster">
        <h2 className="text-title-l text-on-surface">On the roster</h2>
        <dl className="grid gap-x-6 gap-y-1 text-body-m medium:grid-cols-[auto_1fr]">
          <dt className="text-on-surface-variant">Roster name</dt>
          <dd className="text-on-surface">{me.rosterName}</dd>
          <dt className="text-on-surface-variant">Email</dt>
          <dd className="text-on-surface">{me.email}</dd>
          <dt className="text-on-surface-variant">Roles</dt>
          <dd className="text-on-surface">{roleLine(viewer) || kindLabel(viewer.kind)}</dd>
          {memberships.some((m) => m.role !== "NONE") && (
            <>
              <dt className="text-on-surface-variant">Lead roles</dt>
              <dd className="text-on-surface">
                {memberships
                  .filter((m) => m.role !== "NONE")
                  .map((m) => `${roleLabel(m.role)}, ${subteams.find((s) => s.id === m.subteamId)?.name ?? ""}`)
                  .join("; ")}
              </dd>
            </>
          )}
        </dl>
        <p className="text-body-m text-on-surface-variant">Something wrong here? Ask a planner to fix the roster.</p>
      </Card>

      {canHaveCalendarLink(viewer) && (
        <Card variant="outlined" className="p-4">
          <Link href="/my-shifts/calendar-link" className="focus-ring inline-flex items-center gap-2 rounded-shape-sm text-title-m text-primary">
            <Icon name="calendar_month" size={20} />
            My calendar: your shifts in Google Calendar or your phone
            <Icon name="chevron_right" size={20} />
          </Link>
        </Card>
      )}
    </section>
  );
}
