import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";
import { isDevLoginEnabled } from "@/lib/dev-login-guard";
import { devLoginPlugin } from "@/lib/dev-login-plugin";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { adminEmailsFromEnv } from "@/lib/admin-config";
import { loadAppSettings, plannersWebhook } from "@/lib/app-settings";
import { importProviderPhoto } from "@/lib/people/photo-import";
import { newPersonAlert } from "@/lib/slack/messages";
import { appUrl, sendSlack } from "@/lib/slack/send";
import { joinRequestPush } from "@/lib/push/messages";
import { sendPush } from "@/lib/push/send";
import { onTeamDomain, rosterEmailDomains } from "@/lib/roster/config";
import { activeProviders, mapProfile, type ProviderRow } from "@/lib/sign-in/providers";

/** Roster emails are stored lower-case; compare sign-in emails the same way. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Better Auth with the given sign-in providers. No passwords (email-and-password stays off).
 * Whatever the provider, only verified accounts on the roster email domain that belong to an
 * active roster member get in (the hooks below, and mapProfile in sign-in/providers.ts).
 */
export function buildAuth(providers: ProviderRow[]) {
  // Only a provider needs the team's domains (and refuses to start without them).
  const domains = providers.length ? rosterEmailDomains() : [];
  const google = providers.find((p) => p.kind === "GOOGLE");
  const oidc = providers.filter((p) => p.kind === "OIDC");
  return betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  socialProviders: google
    ? {
        google: {
          clientId: google.clientId,
          clientSecret: google.clientSecret!,
          // A hint to Google's account chooser (one domain, or "*" for any Workspace account when
          // the team has several); the checks below decide who gets in.
          hd: domains.length === 1 ? domains[0] : "*",
          prompt: "select_account" as const,
          // Better Auth's default scopes: exactly openid, email and profile. Never the picture.
          mapProfileToUser: (profile: { name?: string; email?: string; email_verified?: boolean; hd?: string; picture?: string }) =>
            mapProfile(google, profile, domains),
          // Refresh the picture's address on each sign-in, so an existing account can get one.
          overrideUserInfoOnSignIn: true,
        },
      }
    : {},
  trustedOrigins: process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : [],
  advanced: {
    // Privacy: keep the least data that works. Sessions do not record IP addresses.
    ipAddress: { disableIpTracking: true },
  },
  databaseHooks: {
    user: {
      create: {
        // The roster is the source of who may sign in: only active roster members get an account.
        before: async (user) => {
          // The provider must have verified the address (sign-in/providers.ts also requires the
          // team's domain); the dev login sets this itself.
          if (!user.emailVerified) return false;
          const email = normalizeEmail(user.email);
          if (!onTeamDomain(email, rosterEmailDomains())) return false;
          const person = await prisma.person.findUnique({ where: { email } });
          if (person && !person.active) return false;
          // Not on the roster yet: they join waiting for a planner's approval, unless the server
          // names them in ADMIN_EMAILS (the first admin must get in) or an admin lets everyone
          // with a team email straight in. Onboarding asks for the rest either way.
          if (!person) {
            const name = (user.name ?? "").replace(/\s+/g, " ").trim().slice(0, 100) || email.split("@")[0];
            const waits = !adminEmailsFromEnv().has(email) && !(await loadAppSettings()).openJoining;
            await prisma.person.create({ data: { email, displayName: name, rosterName: name, kind: "MEMBER", pending: waits } });
          }
          // The picture's address stays only until a session copies it in (photo-import.ts).
          return { data: { ...user } };
        },
        // Link the new account to its roster Person. Runs after Better Auth's transaction
        // commits, and before the first session is created.
        after: async (user) => {
          await prisma.person.updateMany({
            where: { email: normalizeEmail(user.email), userId: null },
            data: { userId: user.id },
          });
          const person = await prisma.person.findUnique({ where: { email: normalizeEmail(user.email) }, select: { pending: true, displayName: true } });
          if (person?.pending) {
            await Promise.all([
              sendSlack([{ webhook: await plannersWebhook(), text: newPersonAlert({ name: person.displayName, appUrl: appUrl() }) }]),
              sendPush("JOIN_REQUEST", { planners: true }, joinRequestPush({ name: person.displayName })),
            ]);
          }
        },
      },
    },
    session: {
      create: {
        // Returning users are re-checked too: a deactivated roster member gets no new session.
        // (Existing sessions are cut off by getViewer(), which checks on every request.)
        before: async (session) => {
          const person = await prisma.person.findUnique({ where: { userId: session.userId } });
          if (!person || !person.active) return false;
          // Privacy: do not store IP address or browser details for members.
          return { data: { ...session, ipAddress: null, userAgent: null } };
        },
        // Copy in the provider's picture (when the person has none), then forget its address;
        // a failure that might pass keeps it for the next sign-in.
        after: async (session) => {
          await importProviderPhoto(session.userId);
        },
      },
    },
  },
  plugins: [
    ...(isDevLoginEnabled() ? [devLoginPlugin()] : []),
    ...(oidc.length
      ? [
          genericOAuth({
            config: oidc.map((p) => ({
              providerId: p.slug,
              name: p.label,
              clientId: p.clientId,
              clientSecret: p.clientSecret!,
              discoveryUrl: p.discoveryUrl ?? undefined,
              authorizationUrl: p.authorizationUrl ?? undefined,
              tokenUrl: p.tokenUrl ?? undefined,
              userInfoUrl: p.userInfoUrl ?? undefined,
              scopes: p.scopes.split(" "),
              pkce: true,
              // OpenID Connect's stable subject, the same whether endpoints come from discovery or are typed in.
              accountSubject: ({ profile }: { profile: Record<string, unknown> }) => String(profile.sub ?? ""),
              mapProfileToUser: (profile: Record<string, unknown>) => mapProfile(p, profile, domains),
              overrideUserInfo: true,
            })),
          }),
        ]
      : []),
    nextCookies(),
  ],
  });
}

/**
 * Better Auth with only the environment's sign-in (Google from GOOGLE_CLIENT_ID and
 * GOOGLE_CLIENT_SECRET). Sessions, sign-out and the dev login do not depend on providers, so
 * they use this; signing in with a provider goes through getAuth() (sign-in/runtime.ts).
 */
export const auth = buildAuth(activeProviders([], process.env));
