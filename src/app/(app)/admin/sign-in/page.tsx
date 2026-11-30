import { ActionForm } from "@/components/action-form";
import { CopyField } from "@/components/copy-field";
import { Banner, Card, Disclosure, Icon, Switch } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { domainList, rosterEmailDomains } from "@/lib/roster/config";
import { requireAdmin } from "@/lib/session";
import { callbackUrl, envGoogle, envOidc } from "@/lib/sign-in/providers";
import { savedProviders } from "@/lib/sign-in/runtime";
import { appUrl } from "@/lib/slack/send";
import { getAppSettings } from "@/lib/app-settings";
import { checkDiscovery, moveProvider, removeProvider, setOpenJoining } from "./actions";
import { ProviderForm } from "./provider-form";

export const dynamic = "force-dynamic";

/** Sign-in providers and how their buttons look. Admins only. */
export default async function SignInPage() {
  await requireAdmin();
  const [providers, settings] = await Promise.all([savedProviders(), getAppSettings()]);
  const fromEnv = envGoogle(process.env);
  const oidcEnv = envOidc(process.env);
  const hasGoogle = providers.some((p) => p.kind === "GOOGLE");
  const base = appUrl();
  return (
    <section className="space-y-6">
      <PageHeader title="Sign-in" back={{ href: "/admin", label: "Admin" }}>
        How people sign in: Google, or any OpenID Connect provider (Microsoft Entra ID, Okta, Keycloak, …). Whatever the
        provider, only verified {domainList(rosterEmailDomains())} accounts of people on the roster get in. Changes apply at once.
      </PageHeader>

      <Card variant="outlined" className="space-y-3 p-4" data-testid="who-can-join">
        <h2 className="text-title-l text-on-surface">Who can join</h2>
        <ActionForm action={setOpenJoining} testId="open-joining-form" className="max-w-xl">
          <Switch name="openJoining" defaultChecked={settings.openJoining}>
            <span>
              <span className="block text-body-l text-on-surface">Let people in without approval</span>
              <span className="block text-body-m text-on-surface-variant">
                Anyone who signs in with a verified {domainList(rosterEmailDomains())} account gets straight in, as a member.
                Asking to be a mentor or a lead still goes to the planners, so nobody counts toward the mentor minimum
                until a planner approves them. Off: new people wait on Planner → Requests.
              </span>
            </span>
          </Switch>
        </ActionForm>
      </Card>

      {fromEnv && !hasGoogle && (
        <Banner tone="info" testId="env-google">
          Google sign-in is set up on the server (GOOGLE_CLIENT_ID). Adding Google here replaces it, so you can change its button.
        </Banner>
      )}

      {oidcEnv && !providers.some((p) => p.slug === oidcEnv.slug) && (
        <Banner tone="info" testId="env-oidc">
          {oidcEnv.label} (ID {oidcEnv.slug}) is set up on the server (OIDC_CLIENT_ID). Adding an OpenID Connect provider here
          with the same ID replaces it.
        </Banner>
      )}

      {providers.length > 0 && (
        <ul className="space-y-3" data-testid="providers">
          {providers.map((p, i) => (
            <li key={p.slug}>
              <Card variant="outlined" className="space-y-3 p-4" data-testid={`provider-${p.slug}`}>
                <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-title-m text-on-surface">{p.label}</span>
                    <span className="block text-body-m text-on-surface-variant">
                      {p.kind === "GOOGLE" ? "Google" : "OpenID Connect"} · ID {p.slug} · {p.enabled ? "shown on the sign-in page" : "hidden"}
                    </span>
                  </span>
                  <span className="flex gap-1">
                    {i > 0 && (
                      <ActionForm action={moveProvider} submitLabel="Move up" submitVariant="text" submitIcon="arrow_upward" className="space-y-0">
                        <input type="hidden" name="slug" value={p.slug} />
                        <input type="hidden" name="direction" value="up" />
                      </ActionForm>
                    )}
                    {i < providers.length - 1 && (
                      <ActionForm action={moveProvider} submitLabel="Move down" submitVariant="text" submitIcon="arrow_downward" className="space-y-0">
                        <input type="hidden" name="slug" value={p.slug} />
                        <input type="hidden" name="direction" value="down" />
                      </ActionForm>
                    )}
                  </span>
                </div>
                {!p.clientSecret && (
                  <Banner tone="error">The saved client secret cannot be read, so this provider is off. Enter the secret again.</Banner>
                )}
                <CopyField label="Callback URL (register it with the provider)" value={callbackUrl(base, p.slug)} testId={`callback-${p.slug}`} />
                <Disclosure summary="Edit" variant="plain" icon="edit">
                  <ProviderForm provider={p} kind={p.kind} />
                </Disclosure>
                <div className="flex flex-wrap gap-2">
                  {p.discoveryUrl && (
                    <ActionForm action={checkDiscovery} submitLabel="Check the discovery URL" submitVariant="tonal" submitIcon="refresh">
                      <input type="hidden" name="slug" value={p.slug} />
                    </ActionForm>
                  )}
                  <ActionForm
                    action={removeProvider}
                    submitLabel="Remove"
                    submitVariant="text"
                    submitIcon="delete"
                    confirm={{ title: `Remove ${p.label}?`, body: "People can no longer sign in with it.", confirmLabel: "Remove" }}
                  >
                    <input type="hidden" name="slug" value={p.slug} />
                  </ActionForm>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3">
        <h2 className="text-title-l text-on-surface">Add a provider</h2>
        {!hasGoogle && (
          <Disclosure summary="Google" supporting="A Google Cloud OAuth client of type Web application" icon="login">
            <p className="mb-4 text-body-m text-on-surface-variant">
              Register <code>{callbackUrl(base, "google")}</code> as an authorized redirect URI.
            </p>
            <ProviderForm kind="GOOGLE" />
          </Disclosure>
        )}
        <Disclosure summary="OpenID Connect" supporting="Microsoft Entra ID, Okta, Keycloak, Authentik and others" icon="key">
          <p className="mb-4 text-body-m text-on-surface-variant">
            Register <code>{base}/api/auth/callback/&lt;ID&gt;</code> as the redirect URI, with the ID you choose below.
          </p>
          <ProviderForm kind="OIDC" />
        </Disclosure>
      </div>
      <p className="flex items-start gap-2 text-body-m text-on-surface-variant">
        <Icon name="info" size={20} className="mt-px shrink-0" />
        Client secrets are encrypted with the server&apos;s BETTER_AUTH_SECRET. If that changes, enter the secrets again.
      </p>
    </section>
  );
}
