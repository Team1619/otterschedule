/**
 * Sign-in providers: Google, or any OpenID Connect provider (Microsoft Entra ID, Okta,
 * Keycloak, Authentik, ...), set up by admins on Admin -> Sign-in. Pure: validation, the
 * login page's buttons, and the settings Better Auth needs.
 *
 * Who may sign in never depends on the provider: the account's email must be verified, on
 * ROSTER_EMAIL_DOMAIN, and belong to an active person on the roster (auth.ts checks the last).
 */
import { onTeamDomain } from "@/lib/roster/config";
import type { IconName } from "@/components/m3/icon";

export type ProviderKind = "GOOGLE" | "OIDC";
export type ButtonStyle = "filled" | "tonal" | "outlined";

/** Icons offered for a sign-in button: generic marks only, never another company's logo. */
export const BUTTON_ICONS = ["login", "key", "badge", "corporate_fare", "school", "groups"] as const satisfies readonly IconName[];
export type ButtonIcon = (typeof BUTTON_ICONS)[number];
export const BUTTON_STYLES: ButtonStyle[] = ["filled", "tonal", "outlined"];

export interface ProviderRow {
  slug: string;
  kind: ProviderKind;
  label: string;
  icon: string;
  style: string;
  position: number;
  enabled: boolean;
  clientId: string;
  /** The decrypted client secret, or null when it cannot be read. */
  clientSecret: string | null;
  discoveryUrl: string | null;
  authorizationUrl: string | null;
  tokenUrl: string | null;
  userInfoUrl: string | null;
  scopes: string;
  trustEmails: boolean;
}

export interface LoginButton {
  slug: string;
  label: string;
  icon: ButtonIcon;
  style: ButtonStyle;
}

// --- Validation --------------------------------------------------------------------------

export interface ProviderInput {
  kind: string;
  slug: string;
  label: string;
  icon: string;
  style: string;
  clientId: string;
  /** Blank on an edit keeps the saved secret. */
  clientSecret: string;
  discoveryUrl: string;
  authorizationUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
  scopes: string;
  trustEmails: boolean;
  enabled: boolean;
}

export type CleanProvider = Omit<ProviderInput, "kind" | "icon" | "style" | "clientSecret" | "discoveryUrl" | "authorizationUrl" | "tokenUrl" | "userInfoUrl"> & {
  kind: ProviderKind;
  icon: ButtonIcon;
  style: ButtonStyle;
  clientSecret: string | null;
  discoveryUrl: string | null;
  authorizationUrl: string | null;
  tokenUrl: string | null;
  userInfoUrl: string | null;
};

const SLUG = /^[a-z][a-z0-9-]{1,29}$/;
/** Better Auth's own routes and built-in providers that a slug must not shadow. */
const RESERVED = new Set(["google", "dev-login", "session", "sign-in", "sign-out", "callback", "oauth2", "email", "credential"]);

function url(v: string, field: string, errors: string[], allowHttp: boolean): string | null {
  const s = v.trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" || (allowHttp && u.protocol === "http:")) return u.toString();
  } catch {
    // reported below
  }
  errors.push(`${field}: an https:// address.`);
  return null;
}

export function validateProvider(
  input: ProviderInput,
  opts: { creating: boolean; allowHttp?: boolean },
): { ok: true; data: CleanProvider } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const kind = input.kind === "GOOGLE" || input.kind === "OIDC" ? input.kind : null;
  if (!kind) errors.push("Type: Google or OpenID Connect.");
  const slug = kind === "GOOGLE" ? "google" : input.slug.trim().toLowerCase();
  if (kind === "OIDC" && !SLUG.test(slug)) errors.push("ID: 2 to 30 lower-case letters, digits or dashes, starting with a letter.");
  else if (kind === "OIDC" && RESERVED.has(slug)) errors.push(`ID: "${slug}" is reserved. Pick another.`);
  const label = input.label.replace(/\s+/g, " ").trim();
  if (!label || label.length > 40) errors.push("Button label: 1 to 40 characters.");
  const icon = (BUTTON_ICONS as readonly string[]).includes(input.icon) ? (input.icon as ButtonIcon) : null;
  if (!icon) errors.push("Button icon: pick one from the list.");
  const style = (BUTTON_STYLES as string[]).includes(input.style) ? (input.style as ButtonStyle) : null;
  if (!style) errors.push("Button style: filled, tonal or outlined.");
  const clientId = input.clientId.trim();
  if (!clientId || clientId.length > 300) errors.push("Client ID: required.");
  const clientSecret = input.clientSecret.trim() || null;
  if (opts.creating && !clientSecret) errors.push("Client secret: required.");
  if (clientSecret && clientSecret.length > 500) errors.push("Client secret: too long.");

  const allowHttp = !!opts.allowHttp;
  let discoveryUrl: string | null = null;
  let authorizationUrl: string | null = null;
  let tokenUrl: string | null = null;
  let userInfoUrl: string | null = null;
  const scopes = input.scopes.split(/[\s,]+/).filter(Boolean);
  if (kind === "OIDC") {
    discoveryUrl = url(input.discoveryUrl, "Discovery URL", errors, allowHttp);
    authorizationUrl = url(input.authorizationUrl, "Authorization URL", errors, allowHttp);
    tokenUrl = url(input.tokenUrl, "Token URL", errors, allowHttp);
    userInfoUrl = url(input.userInfoUrl, "User info URL", errors, allowHttp);
    if (!discoveryUrl && !(authorizationUrl && tokenUrl && userInfoUrl) && !errors.some((e) => e.includes("URL"))) {
      errors.push("Give the discovery URL (…/.well-known/openid-configuration), or the authorization, token and user info URLs.");
    }
    for (const needed of ["openid", "email"]) if (!scopes.includes(needed)) errors.push(`Scopes: include "${needed}".`);
  }

  if (errors.length || !kind || !icon || !style) return { ok: false, errors };
  return {
    ok: true,
    data: {
      kind,
      slug,
      label,
      icon,
      style,
      clientId,
      clientSecret,
      discoveryUrl,
      authorizationUrl,
      tokenUrl,
      userInfoUrl,
      scopes: kind === "GOOGLE" ? "openid email profile" : [...new Set(scopes)].join(" "),
      trustEmails: kind === "OIDC" && input.trustEmails,
      enabled: input.enabled,
    },
  };
}

// --- Login page and Better Auth ----------------------------------------------------------

/** Google from GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET, for installs that predate Admin -> Sign-in. */
export function envGoogle(env: Record<string, string | undefined>): ProviderRow | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return {
    slug: "google",
    kind: "GOOGLE",
    label: "Sign in with Google",
    icon: "login",
    style: "filled",
    position: 0,
    enabled: true,
    clientId,
    clientSecret,
    discoveryUrl: null,
    authorizationUrl: null,
    tokenUrl: null,
    userInfoUrl: null,
    scopes: "openid email profile",
    trustEmails: false,
  };
}

/**
 * One OpenID Connect provider from the environment, so a team without Google can sign in on a
 * new install before an admin sets providers up in the app: OIDC_ID, OIDC_LABEL,
 * OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_DISCOVERY_URL, and OIDC_TRUST_EMAILS=true for
 * providers that never send email_verified. A saved provider with the same ID replaces it.
 */
export function envOidc(env: Record<string, string | undefined>): ProviderRow | null {
  const slug = env.OIDC_ID?.trim().toLowerCase() || "oidc";
  const clientId = env.OIDC_CLIENT_ID?.trim();
  const clientSecret = env.OIDC_CLIENT_SECRET?.trim();
  const discoveryUrl = env.OIDC_DISCOVERY_URL?.trim();
  if (!clientId || !clientSecret || !discoveryUrl || slug === "google") return null;
  return {
    slug,
    kind: "OIDC",
    label: env.OIDC_LABEL?.trim() || "Sign in",
    icon: "login",
    style: "filled",
    position: 0,
    enabled: true,
    clientId,
    clientSecret,
    discoveryUrl,
    authorizationUrl: null,
    tokenUrl: null,
    userInfoUrl: null,
    scopes: "openid email profile",
    trustEmails: env.OIDC_TRUST_EMAILS === "true",
  };
}

/**
 * The providers in use: the providers from the environment (Google, one OpenID Connect) unless
 * a saved one replaces them, then the saved ones that are enabled and whose secret can be
 * read, in order.
 */
export function activeProviders(saved: ProviderRow[], env: Record<string, string | undefined>): ProviderRow[] {
  const usable = saved.filter((p) => p.enabled && p.clientSecret).sort((a, b) => a.position - b.position || a.label.localeCompare(b.label));
  const google = envGoogle(env);
  const oidc = envOidc(env);
  const fromEnv = [
    ...(google && !saved.some((p) => p.kind === "GOOGLE") ? [google] : []),
    ...(oidc && !saved.some((p) => p.slug === oidc.slug) ? [oidc] : []),
  ];
  return [...fromEnv, ...usable];
}

export function loginButtons(active: ProviderRow[]): LoginButton[] {
  return active.map((p) => ({
    slug: p.slug,
    label: p.label,
    icon: (BUTTON_ICONS as readonly string[]).includes(p.icon) ? (p.icon as ButtonIcon) : "login",
    style: (BUTTON_STYLES as string[]).includes(p.style) ? (p.style as ButtonStyle) : "filled",
  }));
}

/** Where the provider sends people back to: register this with the provider. */
export function callbackUrl(baseUrl: string, slug: string): string {
  return `${baseUrl.replace(/\/$/, "")}/api/auth/callback/${slug}`;
}

export interface OidcProfile {
  name?: string;
  email?: string;
  email_verified?: boolean | string;
  hd?: string;
  preferred_username?: string;
  picture?: string;
}

/**
 * Whether a provider's account counts as verified. The email must be on a team domain in
 * every case. Google: verified and from the team's Workspace (`hd`). OpenID Connect: the
 * provider says it is verified, or the admin trusts the provider's addresses (Microsoft Entra
 * ID, for one, never sends email_verified).
 */
export function isVerified(p: Pick<ProviderRow, "kind" | "trustEmails">, profile: OidcProfile, domains: string[]): boolean {
  const email = (profile.email ?? "").toLowerCase();
  if (!onTeamDomain(email, domains)) return false;
  const claimed = profile.email_verified === true || profile.email_verified === "true";
  // Google: from one of the team's Workspace domains (`hd` is the account's Workspace domain).
  if (p.kind === "GOOGLE") return claimed && domains.includes((profile.hd ?? "").toLowerCase());
  return claimed || p.trustEmails;
}

/**
 * Name, email and the picture's address. The picture is copied in once at sign-in
 * (people/photo-import.ts) and the address is then cleared; nothing else is kept.
 */
export function mapProfile(p: Pick<ProviderRow, "kind" | "trustEmails">, profile: OidcProfile, domains: string[]) {
  const email = (profile.email ?? "").toLowerCase();
  const image = typeof profile.picture === "string" && /^https?:\/\//.test(profile.picture) ? profile.picture : undefined;
  return { name: profile.name ?? profile.preferred_username ?? email, email, emailVerified: isVerified(p, profile, domains), image };
}

/** A stable fingerprint of the providers in use, to know when Better Auth must be rebuilt. */
export function fingerprint(active: ProviderRow[]): string {
  return JSON.stringify(
    active.map((p) => [p.slug, p.kind, p.clientId, p.clientSecret, p.discoveryUrl, p.authorizationUrl, p.tokenUrl, p.userInfoUrl, p.scopes, p.trustEmails]),
  );
}
