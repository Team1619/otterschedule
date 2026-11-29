/**
 * Google sign-in settings from the environment. Off unless both GOOGLE_CLIENT_ID and
 * GOOGLE_CLIENT_SECRET are set. `hd` asks Google for accounts on the roster email domain
 * (ROSTER_EMAIL_DOMAIN) only; the roster check is what actually decides who gets in.
 */
import { rosterEmailDomain } from "@/lib/roster/config";

type Env = Record<string, string | undefined>;

export function googleConfig(env: Env = process.env) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  const domain = rosterEmailDomain(env);
  return {
    clientId,
    clientSecret,
    hd: domain,
    prompt: "select_account" as const,
    // Scopes: Better Auth's defaults, which are exactly openid, email and profile.
    // Name and email only: never the profile picture.
    // `hd` in the request is only a hint to Google's account chooser. The sign-in gate refuses
    // unverified accounts, so an account outside the team's Workspace domain is marked
    // unverified here and gets no account.
    mapProfileToUser: (profile: { name?: string; email?: string; email_verified?: boolean; hd?: string }) => ({
      name: profile.name ?? profile.email ?? "",
      email: (profile.email ?? "").toLowerCase(),
      emailVerified: profile.email_verified === true && (profile.hd ?? "").toLowerCase() === domain,
      image: undefined,
    }),
  };
}

export const googleEnabled = (env: Env = process.env) => googleConfig(env) !== null;
