import { ActionForm } from "@/components/action-form";
import { Checkbox, Select, TextField } from "@/components/m3";
import { BUTTON_ICONS, BUTTON_STYLES, type ProviderRow } from "@/lib/sign-in/providers";
import { saveProvider } from "./actions";

const ICON_LABEL: Record<(typeof BUTTON_ICONS)[number], string> = {
  login: "Sign in arrow",
  key: "Key",
  badge: "Badge",
  corporate_fare: "Building",
  school: "School",
  groups: "People",
};

/** Add a provider (no `provider`), or edit one. Secrets are write-only: blank keeps the saved one. */
export function ProviderForm({ provider, kind }: { provider?: ProviderRow; kind: "GOOGLE" | "OIDC" }) {
  const oidc = kind === "OIDC";
  const v = provider;
  return (
    <ActionForm action={saveProvider} submitLabel={v ? "Save" : "Add provider"} testId={v ? `provider-form-${v.slug}` : `add-${kind}`} className="max-w-xl">
      <input type="hidden" name="kind" value={kind} />
      {v && <input type="hidden" name="original" value={v.slug} />}
      {oidc && !v && (
        <TextField
          label="ID"
          name="slug"
          required
          pattern="[a-z][a-z0-9\-]{1,29}"
          supportingText="Lower-case letters, digits and dashes, e.g. microsoft. It is part of the callback URL and cannot change later."
        />
      )}
      <TextField label="Button label" name="label" required maxLength={40} defaultValue={v?.label ?? (oidc ? "Sign in with Microsoft" : "Sign in with Google")} />
      <div className="grid gap-4 medium:grid-cols-2">
        <Select label="Button icon" name="icon" defaultValue={v?.icon ?? "login"}>
          {BUTTON_ICONS.map((i) => (
            <option key={i} value={i}>
              {ICON_LABEL[i]}
            </option>
          ))}
        </Select>
        <Select label="Button style" name="style" defaultValue={v?.style ?? (oidc ? "outlined" : "filled")}>
          {BUTTON_STYLES.map((s) => (
            <option key={s} value={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </Select>
      </div>
      <TextField label="Client ID" name="clientId" required defaultValue={v?.clientId ?? ""} autoComplete="off" />
      <TextField
        label="Client secret"
        name="clientSecret"
        type="password"
        autoComplete="off"
        required={!v}
        supportingText={v ? (v.clientSecret ? "A secret is saved. Leave blank to keep it." : "The saved secret cannot be read (the server secret changed). Enter it again.") : "Stored encrypted; never shown again."}
      />
      {oidc && (
        <>
          <TextField
            label="Discovery URL"
            name="discoveryUrl"
            type="url"
            defaultValue={v?.discoveryUrl ?? ""}
            supportingText="The provider's …/.well-known/openid-configuration address. Or leave it blank and give the three URLs below."
          />
          <div className="grid gap-4 medium:grid-cols-3">
            <TextField label="Authorization URL" name="authorizationUrl" type="url" defaultValue={v?.authorizationUrl ?? ""} />
            <TextField label="Token URL" name="tokenUrl" type="url" defaultValue={v?.tokenUrl ?? ""} />
            <TextField label="User info URL" name="userInfoUrl" type="url" defaultValue={v?.userInfoUrl ?? ""} />
          </div>
          <TextField label="Scopes" name="scopes" defaultValue={v?.scopes ?? "openid email profile"} supportingText="Must include openid and email." />
          <Checkbox name="trustEmails" defaultChecked={v?.trustEmails ?? false}>
            Trust this provider&apos;s email addresses (for providers, such as Microsoft Entra ID, that never say an address is
            verified). Only addresses on the roster domain count either way.
          </Checkbox>
        </>
      )}
      <Checkbox name="enabled" defaultChecked={v?.enabled ?? true}>
        Show on the sign-in page
      </Checkbox>
    </ActionForm>
  );
}
