import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";
import { isDevLoginEnabled } from "@/lib/dev-login-guard";
import { devLoginPlugin } from "@/lib/dev-login-plugin";
import { googleConfig } from "@/lib/google";

/** Roster emails are stored lower-case; compare sign-in emails the same way. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const google = googleConfig();

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  // No passwords (email-and-password stays off). Google sign-in is on when the env vars are
  // set; only accounts on the roster email domain on the active roster get in.
  socialProviders: google ? { google } : {},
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
          // Google must have verified the address; the dev login sets this itself.
          if (!user.emailVerified) return false;
          const person = await prisma.person.findUnique({ where: { email: normalizeEmail(user.email) } });
          if (!person || !person.active) return false;
          // Privacy: name, team email, subteam and role only. No profile picture.
          return { data: { ...user, image: null } };
        },
        // Link the new account to its roster Person. Runs after Better Auth's transaction
        // commits, and before the first session is created.
        after: async (user) => {
          await prisma.person.updateMany({
            where: { email: normalizeEmail(user.email), userId: null },
            data: { userId: user.id },
          });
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
      },
    },
  },
  plugins: [...(isDevLoginEnabled() ? [devLoginPlugin()] : []), nextCookies()],
});
