/**
 * The dev-only "pick a fake user" login. It must never run in production.
 *
 * - Enabled only when DEV_LOGIN=true and NODE_ENV is not "production".
 * - If DEV_LOGIN=true while NODE_ENV=production, the server refuses to start
 *   (see src/instrumentation.ts) rather than silently ignoring the flag.
 */
type Env = Record<string, string | undefined>;

export function isDevLoginEnabled(env: Env = process.env): boolean {
  return env.DEV_LOGIN === "true" && env.NODE_ENV !== "production";
}

export function assertDevLoginSafe(env: Env = process.env): void {
  if (env.DEV_LOGIN === "true" && env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to start: DEV_LOGIN=true is not allowed when NODE_ENV=production. " +
        "Remove DEV_LOGIN from the production environment.",
    );
  }
}
