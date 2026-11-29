import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import * as z from "zod";
import { prisma } from "@/lib/db";
import { isDevLoginEnabled } from "@/lib/dev-login-guard";

/**
 * Dev-only sign-in: POST /api/auth/dev-login { personId } signs in as that roster person.
 * Only registered when isDevLoginEnabled(); the handler re-checks on every call.
 */
export function devLoginPlugin() {
  return {
    id: "dev-login",
    endpoints: {
      devLogin: createAuthEndpoint(
        "/dev-login",
        { method: "POST", body: z.object({ personId: z.string().min(1) }) },
        async (ctx) => {
          if (!isDevLoginEnabled()) throw new APIError("NOT_FOUND");

          const person = await prisma.person.findUnique({ where: { id: ctx.body.personId } });
          if (!person || !person.active) {
            throw new APIError("FORBIDDEN", { message: "Not an active roster member" });
          }

          const adapter = ctx.context.internalAdapter;
          let user = person.userId ? await adapter.findUserById(person.userId) : null;
          if (!user) {
            const found = await adapter.findUserByEmail(person.email);
            user =
              found?.user ??
              (await adapter.createUser(
                { email: person.email, name: person.displayName, emailVerified: true },
                { method: "dev-login" },
              ));
            // The user.create.after hook links new accounts; this covers an existing account.
            await prisma.person.update({ where: { id: person.id }, data: { userId: user.id } });
          }

          const session = await adapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ ok: true });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
