/**
 * The dev-only clock. The fake season has fixed dates, so on the real date its shifts would one
 * day all be over. With DEV_CLOCK set (compose.dev.yaml does), the process starts at that
 * instant and the clock runs on from there, so "ten minutes ago" and "newest first" still work.
 *
 * Only JavaScript's Date changes: timers keep real time, and so does Postgres (`now()` in raw
 * SQL). Prisma's `@default(now())` and `@updatedAt` are filled in by the client, so rows the
 * app writes carry this clock.
 *
 * It must never run in production: like DEV_LOGIN, the server refuses to start with it
 * (see src/instrumentation.ts).
 */
type Env = Record<string, string | undefined>;

const INSTALLED = Symbol.for("otterschedule.devClock");

/** The instant DEV_CLOCK names, or null when it is not set. Throws if it is unsafe or unclear. */
export function devClockStart(env: Env = process.env): number | null {
  const value = env.DEV_CLOCK;
  if (!value) return null;
  if (env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to start: DEV_CLOCK is not allowed when NODE_ENV=production. Remove DEV_CLOCK from the production environment.",
    );
  }
  // Require an offset: without one the instant would depend on the machine's time zone.
  const at = /T.*(Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
  if (Number.isNaN(at)) throw new Error(`DEV_CLOCK must be a date, time and offset like 2026-12-01T12:00:00-07:00, not "${value}".`);
  return at;
}

/** A Date whose "now" is `offset` ms from the real one. Dates built from a value are unchanged. */
export function shiftedDate(RealDate: DateConstructor, offset: number): DateConstructor {
  const now = () => RealDate.now() + offset;
  const shifted: DateConstructor = new Proxy(RealDate, {
    construct: (target, args, newTarget) =>
      Reflect.construct(target, args.length ? args : [now()], newTarget === shifted ? target : newTarget),
    apply: () => new RealDate(now()).toString(),
    get: (target, key) => (key === "now" ? now : Reflect.get(target, key)),
  });
  return shifted;
}

/** Moves this process's clock to DEV_CLOCK. Does nothing when it is not set, or the second time. */
export function installDevClock(env: Env = process.env): void {
  const start = devClockStart(env);
  const g = globalThis as { [INSTALLED]?: boolean };
  if (start === null || g[INSTALLED]) return;
  g[INSTALLED] = true;
  globalThis.Date = shiftedDate(Date, start - Date.now());
  console.log(`Dev clock: starting at ${new Date().toISOString()} (DEV_CLOCK)`);
}
