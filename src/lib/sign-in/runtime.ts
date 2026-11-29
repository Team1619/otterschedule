import "server-only";
import { buildAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { activeProviders, fingerprint, loginButtons, type LoginButton, type ProviderRow } from "./providers";
import { open } from "./secret-box";

/** The saved providers with their secrets opened (null when one cannot be read). */
export async function savedProviders(): Promise<ProviderRow[]> {
  const rows = await prisma.authProvider.findMany({ orderBy: [{ position: "asc" }, { label: "asc" }] });
  const secret = process.env.BETTER_AUTH_SECRET ?? "";
  return rows.map(({ clientSecretSealed, createdAt: _c, updatedAt: _u, ...p }) => ({ ...p, clientSecret: open(clientSecretSealed, secret) }));
}

let built: { key: string; auth: ReturnType<typeof buildAuth> } | null = null;

/** Read fresh each time: only sign-in requests and the sign-in page need it, and it is one small table. */
async function active(): Promise<ProviderRow[]> {
  return activeProviders(await savedProviders(), process.env);
}

/**
 * Better Auth with the sign-in providers in use, rebuilt only when they change. Each server
 * module instance (route handlers, server actions) checks the table itself, so an admin's
 * change applies everywhere at once.
 */
export async function getAuth() {
  const providers = await active();
  const key = fingerprint(providers);
  if (!built || built.key !== key) built = { key, auth: buildAuth(providers) };
  return built.auth;
}

/** The sign-in page's buttons, in order. */
export async function signInButtons(): Promise<LoginButton[]> {
  return loginButtons(await active());
}

export async function isActiveProvider(slug: string): Promise<boolean> {
  return (await active()).some((p) => p.slug === slug);
}
