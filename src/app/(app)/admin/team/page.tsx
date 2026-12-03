import { ActionForm } from "@/components/action-form";
import { Card, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/session";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { getBrand, type AssetKind } from "@/lib/brand/assets";
import { darkSchemeCss } from "@/lib/theme/scheme";
import { cn } from "@/lib/utils";
import { removeTeamAsset, updateTeam, uploadTeamAsset } from "./actions";
import { ImageFileField } from "@/components/image-file-field";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  await requireAdmin();
  const [team, brand] = await Promise.all([getTeam(), getBrand()]);
  const images: { kind: AssetKind; title: string; detail: string; url: string | null; dark?: boolean }[] = [
    { kind: "LOGO", title: "Logo", detail: "On the sign-in page and next to the team name at the top of every page.", url: brand.logo },
    {
      kind: "LOGO_DARK",
      title: "Dark-mode logo",
      detail: "Optional: a version for dark backgrounds. Without it, the logo above shows in both.",
      url: brand.logoDark,
      dark: true,
    },
    { kind: "ICON", title: "Icon", detail: "Optional: a square image for the browser tab and phone home screens.", url: brand.icon },
  ];
  return (
    <section className="space-y-6">
      <PageHeader title="Team" back={{ href: "/admin", label: "Admin" }}>
        Shown as <span data-testid="team-label">{teamLabel(team)}</span> in page titles, calendar feeds and on the
        sign-in page. The brand color sets the whole app&apos;s colors; the logo appears beside the name.
      </PageHeader>
      <ActionForm action={updateTeam} testId="team-form" className="max-w-md">
        <TextField
          label="Team number"
          name="teamNumber"
          inputMode="numeric"
          defaultValue={team.teamNumber ?? ""}
          pattern="[0-9]*"
          supportingText="Your FRC team number. Leave blank to use the team name instead."
        />
        <TextField label="Team name" name="teamName" defaultValue={team.teamName} required maxLength={100} />
        <TextField
          label="Brand color"
          name="brandColor"
          type="color"
          defaultValue={team.brandColor}
          required
          className="w-32"
          supportingText="The app's colors are built from this one."
        />
      </ActionForm>

      <div className="space-y-3">
        {/* The dark-mode logo is previewed on the team's dark surface, whatever the page's theme. */}
        <style dangerouslySetInnerHTML={{ __html: darkSchemeCss(team.brandColor, ".dark-preview") }} />
        <h2 className="text-title-l text-on-surface">Logo and icon</h2>
        <p className="max-w-prose text-body-m text-on-surface-variant">
          PNG, WebP or SVG. Very large PNG and WebP images are scaled down; an SVG must be a plain drawing, with no scripts or links to other files.
        </p>
        <div className="grid gap-3 expanded:grid-cols-3">
          {images.map((img) => (
            <Card key={img.kind} variant="outlined" className="space-y-3 p-4" data-testid={`asset-${img.kind}`}>
              <div>
                <h3 className="text-title-m text-on-surface">{img.title}</h3>
                <p className="text-body-m text-on-surface-variant">{img.detail}</p>
              </div>
              <div
                className={cn("flex h-24 items-center justify-center overflow-hidden rounded-shape-sm p-3", img.dark ? "dark-preview bg-surface" : "bg-surface-container-highest")}
              >
                {img.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- uploaded at runtime
                  <img src={img.url} alt={`Current ${img.title.toLowerCase()}`} className="size-full min-h-0 object-contain" />
                ) : (
                  <span className="text-body-m text-on-surface-variant">None yet</span>
                )}
              </div>
              <ActionForm action={uploadTeamAsset} submitLabel={img.url ? "Replace" : "Upload"} submitVariant="tonal" submitIcon="upload">
                <input type="hidden" name="kind" value={img.kind} />
                <ImageFileField kind="logo" label={`${img.title} file`} name="file" accept=".png,.webp,.svg,image/png,image/webp,image/svg+xml" required />
              </ActionForm>
              {img.url && (
                <ActionForm
                  action={removeTeamAsset}
                  submitLabel="Remove"
                  submitVariant="text"
                  submitIcon="delete"
                  confirm={{ title: `Remove the ${img.title.toLowerCase()}?`, confirmLabel: "Remove" }}
                >
                  <input type="hidden" name="kind" value={img.kind} />
                </ActionForm>
              )}
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
